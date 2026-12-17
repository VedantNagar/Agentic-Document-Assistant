"""
Reads documents for their facts in the background, one at a time: the free
limits are per minute, so two at once would only make both wait.
"""
import logging
import threading
from queue import SimpleQueue

from app.core.llm.client import LLMUnavailableError
from app.core.rag.prompt import in_reading_order
from app.core.timeline.extract import Page, extract_facts, split_into_parts
from app.core.vectorstore.store import get_vector_store
from app.database.connection import SessionLocal
from app.database.models.timeline import Fact, Timeline

logger = logging.getLogger(__name__)

LIMIT_NOTE = "The free AI limits are used up for now. Continue later: what was read so far is kept."
ERROR_NOTE = "Something went wrong while reading. You can try to continue."

_queue: SimpleQueue[int] = SimpleQueue()
_lock = threading.Lock()
_started = False


def enqueue(timeline_id: int) -> None:
    global _started
    _queue.put(timeline_id)
    with _lock:
        if not _started:
            _started = True
            # daemon: an unfinished reading must not keep the server from stopping
            threading.Thread(target=_run, daemon=True).start()


def resume_unfinished() -> None:
    """After a restart the queue is empty, but the user still expects the result."""
    with SessionLocal() as db:
        rows = db.query(Timeline.id).filter(Timeline.status.in_(("queued", "reading"))).order_by(Timeline.id).all()
    for (timeline_id,) in rows:
        enqueue(timeline_id)


def _run() -> None:
    while True:
        timeline_id = _queue.get()
        try:
            _read(timeline_id)
        except LLMUnavailableError:
            _update(timeline_id, status="paused", note=LIMIT_NOTE)
        except Exception:
            logger.exception(f"Reading for timeline {timeline_id} failed")
            try:
                _update(timeline_id, status="paused", note=ERROR_NOTE)
            except Exception:
                logger.exception("Could not save that it failed")


def _update(timeline_id: int, **values) -> bool:
    """False if the timeline is gone: the user removed it or its document meanwhile."""
    with SessionLocal() as db:
        found = db.query(Timeline).filter(Timeline.id == timeline_id).update(values)
        db.commit()
        return bool(found)


def _read(timeline_id: int) -> None:
    with SessionLocal() as db:
        timeline = db.get(Timeline, timeline_id)
        if timeline is None or timeline.status == "ready":
            return
        document = timeline.document
        document_id, workspace_id, filename = document.id, document.workspace_id, document.filename
        done, note = timeline.done_parts, timeline.note if timeline.done_parts else None

    # The chunks together are the whole text, so a scanned file needn't be
    # read with OCR a second time.
    chunks = get_vector_store().get_chunks(workspace_id, document_id)
    pages = [Page(c["page_number"], c["text"]) for c in in_reading_order(chunks)]
    parts = split_into_parts(pages)
    if not _update(timeline_id, status="reading", total_parts=len(parts), note=note):
        return

    for number in range(done, len(parts)):
        part = parts[number]
        facts, unread = extract_facts(part, filename)
        with SessionLocal() as db:
            # Locked, so removing it and saving to it can't happen at once.
            timeline = db.get(Timeline, timeline_id, with_for_update=True)
            if timeline is None:
                return
            if unread:
                # Say so rather than let the list look complete.
                numbers = ", ".join(map(str, unread))
                timeline.note = f"{timeline.note}, {numbers}" if timeline.note else f"Could not be read: page {numbers}"
            for f in facts:
                db.add(Fact(timeline_id=timeline_id, page_number=f.page_number, date=f.date, text=f.text, quote=f.quote))
            timeline.done_parts = number + 1
            db.commit()
        logger.info(f"Timeline {timeline_id}: part {number + 1} of {len(parts)}, {len(facts)} facts")

    _update(timeline_id, status="ready")
