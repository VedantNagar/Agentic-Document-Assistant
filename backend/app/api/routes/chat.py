import json
import logging
import threading
from collections.abc import Callable, Iterator
from itertools import chain
from queue import SimpleQueue

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.config import settings
from app.database.connection import SessionLocal, get_db
from app.database.models.chat import Chat
from app.database.models.message import Message
from app.database.models.user import User
from app.database.models.workspace import Workspace
from app.database.schemas.chat import (
    ChatCreate,
    ChatResponse,
    ChatUpdate,
    MessageRequest,
    MessageResponse,
)
from app.core.agent.agent import Step, answer
from app.core.agent.evidence import EXCERPT_CHARS, Evidence
from app.core.llm.client import LLMUnavailableError
from app.core.llm.generation import AnswerStopped, Generation, register, stop_chat, unregister
from app.core.vectorstore.store import get_vector_store


logger = logging.getLogger(__name__)

LLM_BUSY_MESSAGE = "All language models are busy or unavailable right now. Please try again in a minute."

# Added to an answer the user stopped. It is part of the saved text, so it is
# also there when the answer is copied or reopened later: half a legal answer
# can read like a complete one.
STOPPED_NOTE = "\n\n*(Stopped before the answer was finished.)*"


router = APIRouter(
    prefix="/workspaces/{workspace_id}/chats",
    tags=["Chat"]
)


def _get_workspace(workspace_id: int, user_id: int, db: Session) -> Workspace:
    """Shared helper — fetch workspace and verify ownership."""
    workspace = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.user_id == user_id)
        .first()
    )
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return workspace


def _get_chat(chat_id: int, workspace_id: int, user_id: int, db: Session) -> Chat:
    """Fetch a chat and verify that it is in this workspace, and the workspace is the user's."""
    _get_workspace(workspace_id, user_id, db)
    chat = db.query(Chat).filter(Chat.id == chat_id, Chat.workspace_id == workspace_id).first()
    if not chat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")
    return chat


# ── Chat session endpoints ────────────────────────────────────────────────────

@router.post("", response_model=ChatResponse, status_code=status.HTTP_201_CREATED)
def create_chat(
    workspace_id: int,
    body: ChatCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_workspace(workspace_id, current_user.id, db)

    chat = Chat(workspace_id=workspace_id, title=body.title)
    db.add(chat)
    db.commit()
    db.refresh(chat)
    return chat


@router.get("", response_model=list[ChatResponse])
def list_chats(
    workspace_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_workspace(workspace_id, current_user.id, db)

    return (
        db.query(Chat)
        .filter(Chat.workspace_id == workspace_id)
        .order_by(Chat.created_at.desc())
        .all()
    )


@router.patch("/{chat_id}", response_model=ChatResponse)
def rename_chat(
    workspace_id: int,
    chat_id: int,
    body: ChatUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = _get_chat(chat_id, workspace_id, current_user.id, db)
    chat.title = body.title
    db.commit()
    db.refresh(chat)
    return chat


@router.delete("/{chat_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_chat(
    workspace_id: int,
    chat_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = _get_chat(chat_id, workspace_id, current_user.id, db)

    db.delete(chat)
    db.commit()


# ── Message endpoints ─────────────────────────────────────────────────────────

@router.get("/{chat_id}/messages", response_model=list[MessageResponse])
def get_messages(
    workspace_id: int,
    chat_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = _get_chat(chat_id, workspace_id, current_user.id, db)

    return _with_source_details(workspace_id, chat.messages, db)


def _with_source_details(workspace_id: int, messages: list[Message], db: Session) -> list[MessageResponse]:
    """
    Answers saved before sources carried a filename and excerpt show only
    "Document 1 · p. 44" with no passage. Fill both in when reading, from
    the documents table and the vector store, so old chats are checkable too.
    Nothing is written back; the stored messages stay as they were.
    """
    responses = [MessageResponse.model_validate(m) for m in messages]
    incomplete = [s for r in responses for s in (r.sources or []) if s.filename is None or s.excerpt is None]
    if not incomplete:
        return responses

    doc_ids = {s.document_id for s in incomplete}
    names = dict(db.query(Document.id, Document.filename).filter(Document.id.in_(doc_ids)).all())
    try:
        texts = get_vector_store().get_texts(workspace_id, list({(s.document_id, s.chunk_index) for s in incomplete}))
    except Exception:
        # The chat still opens; those sources just stay without a passage.
        logger.exception("Could not load source excerpts for workspace %s", workspace_id)
        texts = {}

    for source in incomplete:
        if source.filename is None:
            source.filename = names.get(source.document_id)
        if source.excerpt is None and (source.document_id, source.chunk_index) in texts:
            source.excerpt = texts[(source.document_id, source.chunk_index)][:EXCERPT_CHARS]
    return responses


def _delete_question(question_id: int, db: Session) -> None:
    """Drop an unanswered question so the chat history stays consistent."""
    db.query(Message).filter(Message.id == question_id).delete()
    db.commit()


def _write_answer(
    chat_id: int,
    question_id: int,
    generation: Generation,
    pieces: Iterator[str | None | Step],
    sources: Callable[[], list[dict]],
    events: SimpleQueue,
) -> None:
    """
    Collect the answer, pass each piece on to the browser, and save the result.

    Runs in its own thread rather than inside the response: if the user
    refreshes or closes the page halfway, the response is cancelled, but the
    answer is still finished and saved, and is there when they come back.
    It also needs its own database session, because the request's session
    closes together with the response.
    """
    db = SessionLocal()
    try:
        answer = ""
        try:
            for piece in pieces:
                if isinstance(piece, Step):
                    events.put({"type": "step", "text": piece.text})
                elif piece is None:  # this model broke down; another one starts over
                    answer = ""
                    events.put({"type": "restart"})
                else:
                    answer += piece
                    events.put({"type": "text", "text": piece})
        except AnswerStopped:
            if not answer:
                _delete_question(question_id, db)
                events.put({"type": "stopped"})
                return
            answer = answer.rstrip() + STOPPED_NOTE

        message = Message(chat_id=chat_id, role="assistant", content=answer, sources=sources())
        db.add(message)
        db.commit()
        db.refresh(message)
        saved = MessageResponse.model_validate(message).model_dump(mode="json")
        events.put({"type": "done", "message": saved})
    except Exception as exc:
        # The 200 status is already sent, so the failure has to be an event.
        if isinstance(exc, LLMUnavailableError):
            detail = LLM_BUSY_MESSAGE
        else:
            # E.g. the chat was deleted while its answer was being written.
            logger.exception(f"Could not finish the answer in chat {chat_id}")
            detail = "Something went wrong while writing the answer. Please try again."
        try:
            db.rollback()
            _delete_question(question_id, db)
        except Exception:
            logger.exception(f"Could not remove the unanswered question {question_id}")
        events.put({"type": "error", "detail": detail})
    finally:
        unregister(chat_id, generation)
        events.put(None)  # tells _event_stream to stop waiting
        db.close()


def _event_stream(events: SimpleQueue) -> Iterator[str]:
    """Format events as Server-Sent Events: one "data: {json}" line plus a blank line."""
    while (event := events.get()) is not None:
        yield f"data: {json.dumps(event)}\n\n"


def _event_response(events: SimpleQueue) -> StreamingResponse:
    return StreamingResponse(
        _event_stream(events),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            # nginx normally collects a response before passing it on, which
            # would turn the stream back into one long wait. This switches it off.
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{chat_id}/messages", response_class=StreamingResponse)
def send_message(
    workspace_id: int,
    chat_id: int,
    body: MessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    The core RAG endpoint.

    Flow:
      1. Save the user's message to DB.
      2. Find the best passages in this workspace (core/agent/evidence.py).
      3. Collect the last messages of the chat.
      4. Call the LLM and wait for its first words. With the agent switched on,
         it may look in the Timeline or search again first (core/agent/agent.py).
      5. Stream the answer while it is written; save it with its sources at the end.

    The response is a stream of events (Server-Sent Events), each a JSON object:
      {"type": "text", "text": "..."}       the next piece of the answer
      {"type": "step", "text": "..."}       the agent is looking somewhere else
      {"type": "restart"}                   discard the text so far, it starts over
      {"type": "done", "message": {...}}    the saved answer
      {"type": "stopped"}                   stopped before any text; the question was removed
      {"type": "error", "detail": "..."}    no answer; the question was removed
    Problems before the first words are ordinary HTTP errors (404, 503).
    """

    chat = _get_chat(chat_id, workspace_id, current_user.id, db)

    # Update chat title from the first user message so the list is readable.
    if not chat.messages:
        chat.title = body.content[:60]

    # 1. Persist the user message.
    user_message = Message(chat_id=chat_id, role="user", content=body.content)
    db.add(user_message)
    db.flush()
    question_id = user_message.id  # read before the commit, which hands the connection back
    db.commit()

    # From here on the Stop button can find this answer.
    generation = register(chat_id)
    try:
        # 2. Find the passages that fit the question best.
        evidence = Evidence(workspace_id, body.content)

        if not evidence.chunks:
            # No documents processed yet in this workspace.
            pieces: Iterator[str | None | Step] = iter([
                "No documents have been processed in this workspace yet. "
                "Please upload and wait for a document to reach 'ready' status before asking questions."
            ])
        else:
            # 3. Build conversation history for the LLM (last N turns, oldest first).
            recent_messages = (
                db.query(Message)
                .filter(Message.chat_id == chat_id)
                .order_by(Message.created_at.desc())
                .limit(settings.CHAT_HISTORY_LIMIT)
                .all()
            )
            # Reverse so they're in chronological order, exclude the message we just saved.
            history = [
                {"role": m.role, "content": m.content}
                for m in reversed(recent_messages)
                if m.id != question_id
            ]

            # 4. Let the model answer, or look again first if the agent is on.
            # Hand the database connection back while we wait: a slow model can take
            # minutes, and there are only a few connections to share.
            db.close()
            generation.start(answer(evidence, history, settings.AGENT_ENABLED))
            pieces = iter(generation)
            # Waiting for the first piece here, before the response starts, means
            # "no model available" can still be a proper 503.
            pieces = chain([next(pieces)], pieces)
    except Exception as exc:
        # No answer is coming, so don't leave the question behind.
        unregister(chat_id, generation)
        db.rollback()
        _delete_question(question_id, db)
        if isinstance(exc, AnswerStopped):
            events: SimpleQueue = SimpleQueue()
            events.put({"type": "stopped"})
            events.put(None)
            return _event_response(events)
        if isinstance(exc, LLMUnavailableError):
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=LLM_BUSY_MESSAGE)
        raise

    # 5. Write and save the answer in the background, passing it on as it grows.
    events = SimpleQueue()
    threading.Thread(
        target=_write_answer,
        args=(chat_id, question_id, generation, pieces, evidence.sources, events),
        daemon=True,
    ).start()

    return _event_response(events)


@router.post("/{chat_id}/stop")
def stop_answer(
    workspace_id: int,
    chat_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Stop the answer being written in this chat. The text so far is kept.

    Simply closing the connection would not do: that also happens when a page
    is refreshed, and then the answer should be finished.
    """
    _get_chat(chat_id, workspace_id, current_user.id, db)
    return {"stopped": stop_chat(chat_id)}
