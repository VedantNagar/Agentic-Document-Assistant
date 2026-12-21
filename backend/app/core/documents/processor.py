import logging
from pathlib import Path

from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import SessionLocal
from app.database.models.document import Document, DocumentFailure
from app.core.documents.extractor import extract_pages
from app.core.documents.chunker import chunk_pages
from app.core.documents.failures import INTERRUPTED, NO_TEXT, UnreadableDocument, explain
from app.core.embeddings.embedder import get_embedder
from app.core.vectorstore.store import get_vector_store

logger = logging.getLogger(__name__)


def fail_interrupted() -> None:
    """
    Called when the server starts. Reading runs inside the server, so a restart
    stops it, and the document would say "Processing" forever. We don't start
    it again by ourselves: if this very file used up the memory and stopped the
    server, that would repeat endlessly. The user gets a "Try again" button.
    """
    with SessionLocal() as db:
        for document in db.query(Document).filter(Document.status.in_(("uploaded", "processing"))):
            _mark_failed(db, document, INTERRUPTED, can_retry=True)
        db.commit()


def _mark_failed(db: Session, document: Document, reason: str, can_retry: bool) -> None:
    document.status = "failed"
    # merge = replace the reason of an earlier attempt, if there is one
    db.merge(DocumentFailure(document_id=document.id, reason=reason, can_retry=can_retry))


def process_document(document_id: int) -> None:
    """
    Orchestrates the full text-extraction → chunking → embedding → storage
    pipeline for one document.

    Must open its own DB session: FastAPI closes the request session before
    background tasks run, so we cannot reuse it here.

    Status transitions:
        uploaded → processing → ready
                             → failed  (on any unhandled exception, with a reason)
    """

    db = SessionLocal()

    try:
        document = db.query(Document).filter(Document.id == document_id).first()

        if not document:
            logger.error(f"process_document: document {document_id} not found")
            return

        document.status = "processing"
        document.failure = None  # from an earlier attempt
        db.commit()

        logger.info(
            f"Processing document {document_id} "
            f"(workspace {document.workspace_id}): {document.filename}"
        )

        # Construct the local file path from storage_key.
        # storage_key is relative to STORAGE_PATH (e.g. "workspaces/3/uuid_file.pdf").
        # S3 would need a download step here before extraction.
        pdf_path = str(Path(settings.STORAGE_PATH) / document.storage_key)

        # --- Pipeline ---

        pages = extract_pages(pdf_path)
        chunks = chunk_pages(pages)

        if not chunks:
            # PDF had no extractable text at all — probably a fully blank document.
            raise UnreadableDocument(NO_TEXT)

        embedder = get_embedder()
        vectors = embedder.encode([c.text for c in chunks])

        store = get_vector_store()
        # When a document is processed again it may give fewer chunks than
        # before; upsert alone would leave the extra old ones searchable.
        store.delete_document(document_id, document.workspace_id)
        store.upsert(
            chunks=chunks,
            embeddings=vectors,
            document_id=document_id,
            workspace_id=document.workspace_id,
        )

        # --- Done ---

        document.status = "ready"
        db.commit()

        logger.info(
            f"Document {document_id} ready: "
            f"{len(pages)} pages, {len(chunks)} chunks"
        )

    except Exception as exc:
        logger.error(
            f"Failed to process document {document_id}: {exc}",
            exc_info=True
        )

        # Best-effort status update — if the DB itself is broken this will also
        # fail, but we still want to close the session in the finally block.
        try:
            db.rollback()  # if a commit failed, the session refuses work until this
            document = db.query(Document).filter(Document.id == document_id).first()
            if document:
                _mark_failed(db, document, *explain(exc))
                db.commit()
        except Exception:
            logger.error("Could not update document status to failed", exc_info=True)

    finally:
        db.close()
