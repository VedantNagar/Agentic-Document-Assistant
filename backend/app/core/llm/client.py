import logging

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# Ollama's /api/chat endpoint accepts a messages array in the same format
# as OpenAI — role + content pairs. This makes it easy to swap to Groq or
# OpenAI later: change the URL and add an Authorization header, nothing else.
CHAT_ENDPOINT = f"{settings.OLLAMA_BASE_URL}/api/chat"


def chat(messages: list[dict]) -> str:
    """
    Send a list of messages to Ollama and return the assistant's reply.

    messages format:
        [
            {"role": "system",    "content": "..."},
            {"role": "user",      "content": "..."},
            {"role": "assistant", "content": "..."},  # history
            {"role": "user",      "content": "..."},  # current question
        ]

    stream=False means we wait for the full response before returning.
    For a web app this is fine — the HTTP response itself is fast once
    the model finishes generating. Streaming can be added later.
    """

    payload = {
        "model": settings.OLLAMA_MODEL,
        "messages": messages,
        "stream": False,
    }

    logger.info(f"Calling Ollama model={settings.OLLAMA_MODEL} messages={len(messages)}")

    # Generous timeout — a 1.5B model on CPU takes ~10-30s for a full answer.
    response = httpx.post(CHAT_ENDPOINT, json=payload, timeout=120.0)
    response.raise_for_status()

    reply = response.json()["message"]["content"]

    logger.info(f"Ollama replied ({len(reply)} chars)")

    return reply
