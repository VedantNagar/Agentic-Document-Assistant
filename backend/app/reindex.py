"""
Process every document again from its saved PDF. Needed after changing
CHUNK_SIZE, CHUNK_OVERLAP or EMBEDDING_MODEL, which otherwise affect only new
uploads. Stop the backend first: ChromaDB runs inside the app, and two processes
must not write to the same files.

    docker compose stop backend
    docker compose run --rm backend python -m app.reindex
    docker compose start backend
"""
import logging

from app.api.routes.chat import EXCERPT_CHARS
from app.core.documents.processor import process_document
from app.core.vectorstore.store import get_vector_store
from app.database.connection import SessionLocal
from app.database.models.chat import Chat
from app.database.models.document import Document
from app.database.models.message import Message
from app.database.models.user import User  # noqa: F401  (the models refer to each other)
from app.database.models.workspace import Workspace  # noqa: F401


def keep_old_excerpts() -> int:
    """
    Old answers store only the number of the chunk they used, and its text is
    looked up when the chat is opened. After re-chunking, the same number is a
    different passage, so the text has to be saved in the answer first.
    """
    saved = 0
    with SessionLocal() as db:
        rows = db.query(Message, Chat.workspace_id).join(Chat).filter(Message.sources.isnot(None)).all()
        for message, workspace_id in rows:
            missing = [(s["document_id"], s["chunk_index"]) for s in message.sources or [] if s.get("excerpt") is None]
            texts = get_vector_store().get_texts(workspace_id, list(set(missing)))
            if not texts:
                continue
            sources = []
            for s in message.sources:
                key = (s["document_id"], s["chunk_index"])
                if s.get("excerpt") is None and key in texts:
                    s = {**s, "excerpt": texts[key][:EXCERPT_CHARS]}
                    saved += 1
                sources.append(s)
            # A new list, because SQLAlchemy does not notice changes inside a JSON value.
            message.sources = sources
        db.commit()
    return saved


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    print(f"Saved the passage text of {keep_old_excerpts()} sources in old answers")
    with SessionLocal() as db:
        ids = [i for (i,) in db.query(Document.id).order_by(Document.id)]
    for document_id in ids:
        process_document(document_id)
    with SessionLocal() as db:
        for d in db.query(Document).order_by(Document.id):
            print(f"Document {d.id}: {d.status}")


if __name__ == "__main__":
    main()
