import logging
from pathlib import Path

from app.config import settings
from app.database.connection import SessionLocal
from app.database.models.document import Document
from app.core.documents.extractor import extract_pages
from app.core.documents.chunker import chunk_pages
from app.core.embeddings.embedder import get_embedder
from app.core.vectorstore.store import get_vector_store

logger = logging.getLogger(__name__)


def process_document(document_id: int) -> None:
    """
    Orchestrates the full text-extraction → chunking → embedding → storage
    pipeline for one document.

    Must open its own DB session: FastAPI closes the request session before
    background tasks run, so we cannot reuse it here.

    Status transitions:
        uploaded → processing → ready
                             → failed  (on any unhandled exception)
    """

    db = SessionLocal()

    try:
        document = db.query(Document).filter(Document.id == document_id).first()

        if not document:
            logger.error(f"process_document: document {document_id} not found")
            return

        document.status = "processing"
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
            raise ValueError(
                f"No text could be extracted from document {document_id}. "
                "The file may be blank or in an unsupported format."
            )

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
            document = db.query(Document).filter(Document.id == document_id).first()
            if document:
                document.status = "failed"
                db.commit()
        except Exception:
            logger.error("Could not update document status to failed", exc_info=True)

    finally:
        db.close()
