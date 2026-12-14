from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.config import settings
from app.database.connection import get_db
from app.database.models.chat import Chat
from app.database.models.document import Document
from app.database.models.message import Message
from app.database.models.user import User
from app.database.models.workspace import Workspace
from app.database.schemas.chat import (
    ChatCreate,
    ChatResponse,
    MessageRequest,
    MessageResponse,
)
from app.core.rag.retriever import retrieve
from app.core.rag.prompt import build_messages
from app.core.llm.client import LLMUnavailableError, chat as llm_chat


# Enough of a chunk to recognise the passage, without bloating every saved message.
EXCERPT_CHARS = 500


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


@router.delete("/{chat_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_chat(
    workspace_id: int,
    chat_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_workspace(workspace_id, current_user.id, db)

    chat = db.query(Chat).filter(Chat.id == chat_id, Chat.workspace_id == workspace_id).first()
    if not chat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")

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
    _get_workspace(workspace_id, current_user.id, db)

    chat = db.query(Chat).filter(Chat.id == chat_id, Chat.workspace_id == workspace_id).first()
    if not chat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")

    return chat.messages


@router.post("/{chat_id}/messages", response_model=MessageResponse)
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
      2. Retrieve top-k relevant chunks from ChromaDB (filtered by workspace).
      3. Build the prompt: system + context + conversation history + question.
      4. Call the LLM and get an answer.
      5. Save the assistant's reply with source citations.
      6. Return the assistant message.
    """

    _get_workspace(workspace_id, current_user.id, db)

    chat = db.query(Chat).filter(Chat.id == chat_id, Chat.workspace_id == workspace_id).first()
    if not chat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")

    # Update chat title from the first user message so the list is readable.
    if not chat.messages:
        chat.title = body.content[:60]

    # 1. Persist the user message.
    user_message = Message(chat_id=chat_id, role="user", content=body.content)
    db.add(user_message)
    db.commit()

    # 2. Retrieve relevant chunks from the vector store.
    chunks = retrieve(query=body.content, workspace_id=workspace_id)

    if not chunks:
        # No documents processed yet in this workspace.
        answer = (
            "No documents have been processed in this workspace yet. "
            "Please upload and wait for a document to reach 'ready' status before asking questions."
        )
        sources = []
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
            if m.id != user_message.id
        ]

        # Attach file names so the prompt and the citations can say which
        # document a passage came from, not just its page number.
        doc_ids = {c["document_id"] for c in chunks}
        filenames = dict(
            db.query(Document.id, Document.filename)
            .filter(Document.id.in_(doc_ids), Document.workspace_id == workspace_id)
            .all()
        )
        for c in chunks:
            c["filename"] = filenames.get(c["document_id"], "Document")

        # 4. Build the full prompt and call the LLM.
        messages = build_messages(
            question=body.content,
            context_chunks=chunks,
            history=history,
        )
        try:
            answer = llm_chat(messages)
        except LLMUnavailableError:
            # Drop the unanswered question so the chat history stays consistent.
            db.delete(user_message)
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="All language models are busy or unavailable right now. Please try again in a minute.",
            )

        # 5. Format sources for the response (deduplicated by page).
        seen = set()
        sources = []
        for c in chunks:
            key = (c["document_id"], c["page_number"])
            if key not in seen:
                seen.add(key)
                sources.append({
                    "document_id": c["document_id"],
                    "page_number": c["page_number"],
                    "chunk_index": c["chunk_index"],
                    "filename": c["filename"],
                    "excerpt": c["text"][:EXCERPT_CHARS],
                })

    # 6. Persist and return the assistant message.
    assistant_message = Message(
        chat_id=chat_id,
        role="assistant",
        content=answer,
        sources=sources,
    )
    db.add(assistant_message)
    db.commit()
    db.refresh(assistant_message)

    return assistant_message
