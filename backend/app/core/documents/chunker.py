import logging
from dataclasses import dataclass

from app.config import settings
from app.core.documents.extractor import ExtractionResult

logger = logging.getLogger(__name__)


@dataclass
class Chunk:
    text: str
    page_number: int    # 1-indexed, from the source page
    chunk_index: int    # 0-indexed, global across the whole document


def chunk_pages(pages: list[ExtractionResult]) -> list[Chunk]:
    """
    Split each page's text into overlapping chunks and return a flat list
    ordered by page then position within page.

    Empty pages (blank or failed OCR) are skipped silently.
    """

    all_chunks: list[Chunk] = []
    global_index = 0

    for page in pages:
        text = page.text.strip()

        if not text:
            logger.debug(f"Page {page.page_number}: empty, skipping")
            continue

        page_chunks = _split_text(text)

        for chunk_text in page_chunks:
            all_chunks.append(Chunk(
                text=chunk_text,
                page_number=page.page_number,
                chunk_index=global_index,
            ))
            global_index += 1

    logger.info(f"Produced {len(all_chunks)} chunks from {len(pages)} pages")
    return all_chunks


def _split_text(text: str) -> list[str]:
    """
    Slide a window of CHUNK_SIZE characters across the text,
    stepping forward by (CHUNK_SIZE - CHUNK_OVERLAP) each time.

    Before committing a cut, we look backwards from the hard boundary
    for a natural break point in this priority order:
      1. Sentence end   ". "
      2. Newline        "\n"
      3. Word boundary  " "
      4. Hard cut       (only if none of the above exist in the window)

    This keeps sentences intact whenever possible, which matters for
    the embedding model — a mid-sentence split produces a weaker vector.
    """

    chunk_size = settings.CHUNK_SIZE
    overlap = settings.CHUNK_OVERLAP
    chunks: list[str] = []

    start = 0
    text_len = len(text)

    while start < text_len:
        end = min(start + chunk_size, text_len)

        # Only hunt for a soft break if we haven't reached the end of the text.
        if end < text_len:
            soft_break = _find_soft_break(text, start, end)
            if soft_break is not None:
                end = soft_break

        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)

        # Advance start so the next chunk overlaps by `overlap` characters.
        next_start = end - overlap

        # `end - overlap` usually lands inside a word ("...Respo|ndent)."),
        # so the next chunk, and the excerpt shown to the user as its
        # source, would start with a broken word. Move forward to the next
        # word start; the overlap gets a few characters shorter, which is
        # harmless.
        if 0 < next_start < end and not text[next_start - 1].isspace():
            space = text.find(" ", next_start, end)
            newline = text.find("\n", next_start, end)
            boundary = min((i for i in (space, newline) if i != -1), default=-1)
            if boundary != -1:
                next_start = boundary + 1

        # Safety: never go backwards — this would cause an infinite loop
        # on a pathological input (e.g. a single word longer than chunk_size).
        if next_start <= start:
            next_start = end

        start = next_start

    return chunks


def _find_soft_break(text: str, start: int, end: int) -> int | None:
    """
    Look backwards from `end` for a natural break point within [start, end).
    Returns the index just after the break character, or None if not found.
    """

    for separator in (". ", "\n", " "):
        pos = text.rfind(separator, start, end)
        # Only use this position if it gives us at least some content —
        # pos == start would produce an empty chunk.
        if pos > start:
            return pos + len(separator)

    return None
