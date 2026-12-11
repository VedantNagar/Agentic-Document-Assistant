import logging

from app.config import settings
from app.core.embeddings.embedder import get_embedder
from app.core.vectorstore.store import get_vector_store

logger = logging.getLogger(__name__)


def retrieve(
    query: str,
    workspace_id: int,
    document_id: int | None = None,
) -> list[dict]:
    """
    Embed the query and return the top-k most relevant chunks.

    Optionally filter to a single document — useful when the user says
    "in this specific petition, what does it say about bail?"

    Returns a list of dicts with keys:
        text, page_number, document_id, chunk_index, distance
    """

    embedder = get_embedder()
    query_vector = embedder.encode([query])[0]

    store = get_vector_store()
    results = store.query(
        query_embedding=query_vector,
        workspace_id=workspace_id,
        n_results=settings.RAG_TOP_K,
        document_id=document_id,
    )

    logger.info(
        f"Retrieved {len(results)} chunks for query "
        f"(workspace={workspace_id}, doc={document_id})"
    )

    return results
