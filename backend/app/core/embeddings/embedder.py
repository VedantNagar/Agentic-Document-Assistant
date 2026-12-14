import logging
import threading
from typing import Optional

from sentence_transformers import SentenceTransformer

from app.config import settings

logger = logging.getLogger(__name__)


class Embedder:
    """
    Thin wrapper around SentenceTransformer.

    Encodes text into fixed-size float vectors (384 dims for bge-small).
    normalize_embeddings=True makes dot product equivalent to cosine
    similarity, which is what ChromaDB uses by default.
    """

    def __init__(self, model_name: str):
        logger.info(f"Loading embedding model: {model_name}")
        # On first run this downloads the model from HuggingFace (~130MB).
        # On subsequent runs it loads from the local cache.
        self._model = SentenceTransformer(model_name)
        logger.info("Embedding model loaded")

    def encode(self, texts: list[str]) -> list[list[float]]:
        """
        Encode a list of strings into embedding vectors.

        Returns a list of float lists — one vector per input text.
        Processes in batches of EMBEDDING_BATCH_SIZE to control RAM usage.
        """

        if not texts:
            return []

        vectors = self._model.encode(
            texts,
            batch_size=settings.EMBEDDING_BATCH_SIZE,
            normalize_embeddings=True,  # unit vectors → cosine sim = dot product
            show_progress_bar=False,
        )

        # sentence-transformers returns a numpy array; convert to plain Python
        # lists so the result is JSON-serialisable and ChromaDB-compatible.
        return vectors.tolist()


# Module-level singleton — the model is loaded once when first needed
# and reused for every subsequent call. Loading it per-request would
# cost several seconds each time.
_embedder: Optional[Embedder] = None
# Background processing runs in a thread pool, so two uploads right after a
# restart can both reach "_embedder is None" at once and load the model twice.
_embedder_lock = threading.Lock()


def get_embedder() -> Embedder:
    """Return the shared Embedder instance, creating it on first call."""

    global _embedder

    if _embedder is None:
        with _embedder_lock:
            # Checked again inside the lock: another thread may have created it
            # while we were waiting.
            if _embedder is None:
                _embedder = Embedder(settings.EMBEDDING_MODEL)

    return _embedder
