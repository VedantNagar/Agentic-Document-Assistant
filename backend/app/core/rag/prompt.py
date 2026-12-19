from app.core.rag.references import CORRECTION_RULE, RULE

SYSTEM_PROMPT = """You are a legal research assistant. Your job is to answer questions \
about legal documents — writ petitions, court orders, affidavits, judgments, and similar material.

Rules you must follow:
1. Answer ONLY using the context passages provided below. Do not use outside knowledge.
2. If the answer is not in the context, say clearly: "I could not find this information in the uploaded documents."
3. Always cite the document and page number(s) where you found the information, e.g. "(order.pdf, Page 4)".
4. Be precise and factual. Do not speculate or add opinions. Passages are only parts of the \
documents: never say that a list of dates, events or amounts is complete ("these are all") unless a \
TIMELINE section below gives it and does not say that facts are missing. Otherwise say that the list \
may not be complete and that the Timeline tab lists the facts from a reading of whole documents.
5. If a question has multiple parts, answer each part separately.
6. Use plain language — the person asking may not be a lawyer.
7. When a passage says "it", "he", "she", "they" or "the said party", name who that is only if \
the surrounding text makes it clear. If it does not, do not guess: quote the sentence and say \
that the passage does not make clear who is meant.
8. "[…]" inside a passage means that some text of that page is left out there."""


def _join(first: str, second: str) -> str:
    """Join two neighbouring chunks, dropping the text that both contain."""
    for length in range(min(len(first), len(second)), 0, -1):
        if first.endswith(second[:length]):
            return first + second[length:]
    return f"{first} {second}"


def in_reading_order(chunks: list[dict]) -> list[dict]:
    """
    One passage per page, with its chunks in the order they have in the document.

    Search returns the best match first. In that order "It agreed to vacate" can
    come before the sentence that says who "it" is, or far away from it, and the
    model then picks the wrong party.
    """
    # Documents keep the order of their best match; only the text inside is sorted.
    rank: dict[int, int] = {}
    for c in chunks:
        rank.setdefault(c["document_id"], len(rank))

    pages: list[dict] = []
    previous = None
    for c in sorted(chunks, key=lambda c: (rank[c["document_id"]], c["chunk_index"])):
        same_page = previous and (
            (previous["document_id"], previous["page_number"]) == (c["document_id"], c["page_number"])
        )
        if not same_page:
            pages.append(dict(c))
        elif c["chunk_index"] == previous["chunk_index"] + 1:
            pages[-1]["text"] = _join(pages[-1]["text"], c["text"])
        else:
            pages[-1]["text"] += "\n[…]\n" + c["text"]
        previous = c
    return pages


def build_messages(
    question: str,
    context_chunks: list[dict],
    history: list[dict],
    notes: dict[tuple[int, int], str] | None = None,
    corrections: dict[tuple[int, int], list[dict]] | None = None,
    timeline: str = "",
) -> list[dict]:
    """
    Assemble the full message list to send to the LLM.

    Structure:
        [system]              ← instructions + retrieved context
        [user / assistant]*   ← conversation history (last N turns)
        [user]                ← the current question

    Putting context in the system message keeps it stable across the
    conversation — the model always has the full source material available,
    not just what fits around the latest user message.
    """

    # Only for pages that were found; see references.py.
    notes, corrections = notes or {}, corrections or {}
    pages = in_reading_order(context_chunks)
    found = {(c["document_id"], c["page_number"]) for c in pages}
    rules = [SYSTEM_PROMPT]
    if found & notes.keys():
        rules.append(RULE)
    if found & corrections.keys():
        rules.append(CORRECTION_RULE)

    # Label each chunk with its file AND page: with several documents in a
    # workspace, "Page 4" alone is ambiguous and so would the citations be.
    context_text = "\n\n".join(
        "\n".join(filter(None, [
            f"[{c.get('filename', 'Document')}, Page {c['page_number']}]",
            c["text"],
            notes.get((c["document_id"], c["page_number"])),
            *(
                f'Correction: "{x["quote"]}" The user checked this: {x["text"]}'
                for x in corrections.get((c["document_id"], c["page_number"]), [])
            ),
        ]))
        for c in pages
    )

    if timeline:
        context_text += (
            "\n\n--- TIMELINE ---\nFacts saved from an earlier reading of whole documents. "
            f"Cite the file and page of each one you use.\n\n{timeline}"
        )

    system_content = (
        "\n".join(rules) + "\n\n"
        f"--- DOCUMENT CONTEXT ---\n"
        f"{context_text}\n"
        f"--- END CONTEXT ---"
    )

    messages = [{"role": "system", "content": system_content}]

    # Append prior turns so the model can handle follow-up questions.
    messages.extend(history)

    # The current question goes last.
    messages.append({"role": "user", "content": question})

    return messages
