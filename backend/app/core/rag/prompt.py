SYSTEM_PROMPT = """You are a legal research assistant. Your job is to answer questions \
about legal documents — writ petitions, court orders, affidavits, judgments, and similar material.

Rules you must follow:
1. Answer ONLY using the context passages provided below. Do not use outside knowledge.
2. If the answer is not in the context, say clearly: "I could not find this information in the uploaded documents."
3. Always cite the document and page number(s) where you found the information, e.g. "(order.pdf, Page 4)".
4. Be precise and factual. Do not speculate or add opinions.
5. If a question has multiple parts, answer each part separately.
6. Use plain language — the person asking may not be a lawyer."""


def build_messages(
    question: str,
    context_chunks: list[dict],
    history: list[dict],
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

    # Label each chunk with its file AND page: with several documents in a
    # workspace, "Page 4" alone is ambiguous and so would the citations be.
    context_text = "\n\n".join(
        f"[{c.get('filename', 'Document')}, Page {c['page_number']}]\n{c['text']}"
        for c in context_chunks
    )

    system_content = (
        f"{SYSTEM_PROMPT}\n\n"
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
