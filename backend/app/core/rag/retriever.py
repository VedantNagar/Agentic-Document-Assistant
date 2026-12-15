import logging
from collections import defaultdict

from app.config import settings
from app.core.embeddings.embedder import get_embedder
from app.core.rag.keywords import rank_by_words
from app.core.vectorstore.store import get_vector_store

logger = logging.getLogger(__name__)

# How far down each list we look. More than the passages we finally use, so one
# that is 12th by meaning and 3rd by words still gets its chance.
CANDIDATES = 40

# From the paper that introduced Reciprocal Rank Fusion. It softens the gap
# between first and second place, so one list can't overrule the other alone.
RRF_K = 60


def retrieve(
    query: str,
    workspace_id: int,
    document_id: int | None = None,
) -> list[dict]:
    """
    Find the passages that best match the question ("hybrid search").

    Two searches with opposite strengths:
      - by meaning: "rent" finds "amount payable each month", but a name or a
        section number is just a vague signal
      - by exact words: finds "Deshmukh" or "Section 138", but knows no synonyms

    Optionally filter to a single document — useful when the user says
    "in this specific petition, what does it say about bail?"

    Returns a list of dicts with keys:
        text, page_number, document_id, chunk_index
    """
    store = get_vector_store()

    by_meaning = store.query(
        query_embedding=get_embedder().encode_query(query),
        workspace_id=workspace_id,
        n_results=CANDIDATES,
        document_id=document_id,
    )

    chunks = store.get_chunks(workspace_id=workspace_id, document_id=document_id)
    order = rank_by_words(query, [c["text"] for c in chunks])
    by_words = [chunks[i] for i in order[:CANDIDATES]]

    results = _combine([by_meaning, by_words])[: settings.RAG_TOP_K]

    logger.info(
        f"Retrieved {len(results)} of {len(chunks)} chunks "
        f"(workspace={workspace_id}, doc={document_id}, word matches={len(order)})"
    )
    return results


def _combine(rankings: list[list[dict]]) -> list[dict]:
    """
    Merge ranked lists with Reciprocal Rank Fusion.

    Only the *position* in each list counts, because the scores themselves can't
    be compared: one is an angle between vectors, the other a word count formula.
    Each list gives a passage 1 / (60 + position), so passages near the top of
    either list rise, and those found by both rise most.
    """
    scores: dict[tuple[int, int], float] = defaultdict(float)
    passages: dict[tuple[int, int], dict] = {}
    for ranking in rankings:
        for position, chunk in enumerate(ranking, start=1):
            key = (chunk["document_id"], chunk["chunk_index"])
            scores[key] += 1 / (RRF_K + position)
            passages[key] = chunk
    return [passages[key] for key in sorted(scores, key=scores.get, reverse=True)]
