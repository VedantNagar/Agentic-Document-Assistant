"""
The agent: one model in a short loop that may look again before it answers.

The app has already searched once, so a simple question needs one request, as
it would without the agent. If the passages aren't enough, the model asks for a
tool instead of answering. Our code runs it, adds what it found to the prompt
and asks again. The last request offers no tools, so it has to answer.

The tools only read, and only in the question's own workspace. So a text in a
document that tries to give the model orders can't make it do any harm.
"""
import logging
from collections.abc import Iterator
from dataclasses import dataclass

from app.core.agent.evidence import Evidence
from app.core.llm.client import ToolCall, stream_chat

logger = logging.getLogger(__name__)

MAX_REQUESTS = 3

SEARCH = {
    "type": "function",
    "function": {
        "name": "search_again",
        "description": "Search the documents with other words. Finds the passages that fit best, not all of them.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "What to look for, with the full names of people and things"}
            },
            "required": ["query"],
        },
    },
}

_YEAR = {"type": ["integer", "string", "null"]}
TIMELINE = {
    "type": "function",
    "function": {
        "name": "look_in_timeline",
        "description": "List the dated events, payments and other facts saved from a reading of whole documents.",
        "parameters": {
            "type": "object",
            "properties": {
                "from_year": {**_YEAR, "description": "Only from this year on. Leave out for all years."},
                "to_year": {**_YEAR, "description": "Only up to this year. Leave out for all years."},
            },
        },
    },
}

TOOLS_RULE = """Before you answer, check whether the context is enough. If it answers the question, answer now. \
Otherwise call a tool instead of writing anything:
- search_again: if the passages don't have the answer. Never write that you could not find something \
before you have tried this. If the question refers to earlier messages ("when was that?"), the passages \
were found without knowing what "that" is, so search for it by name."""

TIMELINE_RULE = """
- look_in_timeline: if the question needs many events or facts together, such as a full history, \
the important dates, everything in a period, or a list of payments. Passages show only some of them."""

NO_TIMELINE_RULE = """
The Timeline has no facts yet. If the question asks for a full history or a complete list, answer from the \
passages and say that the list may not be complete, and that "Read document" in the Timeline tab helps with such questions."""


@dataclass(frozen=True)
class Step:
    """Shown to the user while the agent looks again."""

    text: str


def answer(evidence: Evidence, history: list[dict], use_tools: bool) -> Iterator[str | None | Step]:
    """
    Yield the answer in pieces, like stream_chat, with a Step whenever the agent
    looks somewhere. With use_tools off it is a single request.
    """
    used: set[ToolCall] = set()
    for request in range(1, MAX_REQUESTS + 1):
        tools, rule = (_tools(evidence) if use_tools and request < MAX_REQUESTS else ([], ""))
        wrote = False
        calls: list[ToolCall] = []
        for piece in stream_chat(evidence.messages(history), tools, rule):
            if isinstance(piece, list):
                calls = piece  # always the last piece
                continue
            wrote = piece is not None
            yield piece
        if not calls:
            return
        if wrote:
            yield None  # "Let me check…" is not part of the answer

        found = False
        for call in calls:
            if call in used:
                continue
            used.add(call)
            logger.info(f"Agent, request {request}: {call.name}")  # not the words: they are about a legal case
            if call.name == "look_in_timeline":
                yield Step("Looking in the Timeline…")
                found |= evidence.look_in_timeline(_year(call, "from_year"), _year(call, "to_year"))
            elif call.name == "search_again" and (query := str(call.get("query") or "").strip()):
                yield Step("Searching again with other words…")
                found |= evidence.search(query[:500])
        if not found:
            use_tools = False  # nothing new: asking once more would only repeat this


def _tools(evidence: Evidence) -> tuple[list[dict], str]:
    if evidence.has_timeline:
        return [SEARCH, TIMELINE], TOOLS_RULE + TIMELINE_RULE
    return [SEARCH], TOOLS_RULE + NO_TIMELINE_RULE


def _year(call: ToolCall, name: str) -> int | None:
    # "2021-03" and "2021" both happen, whatever the description says.
    digits = str(call.get(name) or "")[:4]
    return int(digits) if digits.isascii() and digits.isdigit() else None
