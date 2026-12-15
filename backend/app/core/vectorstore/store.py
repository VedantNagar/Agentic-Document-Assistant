import logging
import threading

import chromadb
from chromadb.config import Settings as ChromaSettings

from app.config import settings
from app.core.documents.chunker import Chunk

logger = logging.getLogger(__name__)

# ChromaDB persists its data here — keep it out of the storage/ folder
# so document files and vector data stay separate.
CHROMA_PATH = "chroma"

# One global collection for all documents across all workspaces.
# We filter by workspace_id or document_id at query time using metadata.
COLLECTION_NAME = "documents"


class VectorStore:
    """
    Wrapper around a persistent ChromaDB collection.

    Documents from all workspaces live in one collection.
    Metadata fields (workspace_id, document_id, page_number, chunk_index)
    allow filtered queries so each user only searches their own documents.
    """

    def __init__(self):
        self._client = chromadb.PersistentClient(
            path=CHROMA_PATH,
            settings=ChromaSettings(anonymized_telemetry=False),
        )
        self._collection = self._client.get_or_create_collection(
            name=COLLECTION_NAME,
            # cosine distance pairs naturally with normalised bge embeddings
            metadata={"hnsw:space": "cosine"},
        )
        logger.info(
            f"VectorStore ready — collection '{COLLECTION_NAME}' "
            f"has {self._collection.count()} vectors"
        )

    def upsert(
        self,
        chunks: list[Chunk],
        embeddings: list[list[float]],
        document_id: int,
        workspace_id: int,
    ) -> None:
        """
        Store chunk texts + their vectors in ChromaDB.

        Uses upsert so re-processing a document replaces existing vectors
        instead of creating duplicates.
        Each vector gets a deterministic id — workspace:document:chunk_index —
        so the same chunk always maps to the same slot.
        """

        if not chunks:
            return

        ids = [
            f"ws{workspace_id}:doc{document_id}:chunk{c.chunk_index}"
            for c in chunks
        ]

        metadatas = [
            {
                "workspace_id": workspace_id,
                "document_id": document_id,
                "page_number": c.page_number,
                "chunk_index": c.chunk_index,
            }
            for c in chunks
        ]

        documents = [c.text for c in chunks]

        self._collection.upsert(
            ids=ids,
            embeddings=embeddings,
            documents=documents,
            metadatas=metadatas,
        )

        logger.info(
            f"Upserted {len(chunks)} vectors for "
            f"document_id={document_id} workspace_id={workspace_id}"
        )

    def query(
        self,
        query_embedding: list[float],
        workspace_id: int,
        n_results: int = 5,
        document_id: int | None = None,
    ) -> list[dict]:
        """
        Find the n_results most similar chunks to the query vector.

        Always filters by workspace_id so users can't see each other's data.
        Optionally narrow further to a single document.

        Returns a list of dicts with keys: text, page_number, document_id,
        chunk_index, distance.
        """

        results = self._collection.query(
            query_embeddings=[query_embedding],
            n_results=n_results,
            where=self._filter(workspace_id, document_id),
            include=["documents", "metadatas", "distances"],
        )

        # Flatten ChromaDB's nested list format into a simple list of dicts
        output = []
        for text, meta, dist in zip(
            results["documents"][0],
            results["metadatas"][0],
            results["distances"][0],
        ):
            output.append({
                "text": text,
                "page_number": meta["page_number"],
                "document_id": meta["document_id"],
                "chunk_index": meta["chunk_index"],
                "distance": dist,
            })

        return output

    def get_chunks(self, workspace_id: int, document_id: int | None = None) -> list[dict]:
        """
        All chunks of a workspace (or one document), without their vectors.
        The word search has to see every chunk to know which words are rare.
        """
        found = self._collection.get(
            where=self._filter(workspace_id, document_id),
            include=["documents", "metadatas"],
        )
        return [
            {
                "text": text,
                "page_number": m["page_number"],
                "document_id": m["document_id"],
                "chunk_index": m["chunk_index"],
            }
            for text, m in zip(found["documents"], found["metadatas"])
        ]

    @staticmethod
    def _filter(workspace_id: int, document_id: int | None) -> dict:
        """Every search goes through this, so none can forget the workspace."""
        if document_id is None:
            return {"workspace_id": workspace_id}
        return {"$and": [{"workspace_id": workspace_id}, {"document_id": document_id}]}

    def get_texts(self, workspace_id: int, keys: list[tuple[int, int]]) -> dict[tuple[int, int], str]:
        """
        Fetch chunk texts by (document_id, chunk_index), using the same
        deterministic ids as upsert. Chunks that no longer exist (document
        deleted) are simply missing from the result.
        """
        if not keys:
            return {}
        ids = [f"ws{workspace_id}:doc{d}:chunk{i}" for d, i in keys]
        found = self._collection.get(ids=ids, include=["documents", "metadatas"])
        return {
            (m["document_id"], m["chunk_index"]): text
            for text, m in zip(found["documents"], found["metadatas"])
        }

    def delete_document(self, document_id: int, workspace_id: int) -> None:
        """Remove all vectors that belong to a specific document."""

        self._collection.delete(
            where={
                "$and": [
                    {"workspace_id": workspace_id},
                    {"document_id": document_id},
                ]
            }
        )

        logger.info(
            f"Deleted vectors for document_id={document_id} "
            f"workspace_id={workspace_id}"
        )


    def delete_workspace(self, workspace_id: int) -> None:
        """Remove all vectors of every document in a workspace."""

        self._collection.delete(where={"workspace_id": workspace_id})

        logger.info(f"Deleted vectors for workspace_id={workspace_id}")


_store: VectorStore | None = None
# Background processing runs in a thread pool. Two documents processed at
# once right after a restart both found _store empty and opened ChromaDB
# simultaneously, which crashes inside chromadb (KeyError: 'chroma') and
# marked both documents as failed. The lock lets only one thread create it.
_store_lock = threading.Lock()


def get_vector_store() -> VectorStore:
    """Return the shared VectorStore instance, creating it on first call."""

    global _store

    if _store is None:
        with _store_lock:
            # Checked again inside the lock: another thread may have created it
            # while we were waiting.
            if _store is None:
                _store = VectorStore()

    return _store
