"""
Everything found for one question: passages from the search, and facts from
the Timeline once the agent looked there. Also runs the agent's two tools.

Opens its own database sessions, because the agent works in a thread that
outlives the request's session.
"""
from collections import defaultdict

from app.core.rag.keywords import rank_by_words
from app.core.rag.prompt import build_messages
from app.core.rag.references import corrections_by_page, notes_by_page
from app.core.rag.retriever import retrieve
from app.core.rag.whole_case import asks_for_whole_case, year_asked
from app.database.connection import SessionLocal
from app.database.models.document import Document
from app.database.models.timeline import Correction, Fact, Timeline

# Enough of a chunk to recognise the passage, without bloating every saved message.
EXCERPT_CHARS = 500

# New passages a further search may add. The text of all requests for one
# question has to fit into Groq's free limit of 8,000 tokens a minute.
MAX_NEW_CHUNKS = 8

# About 2,200 tokens, for the same reason.
MAX_FACT_CHARS = 9000


class Evidence:
    def __init__(self, workspace_id: int, question: str) -> None:
        self.workspace_id = workspace_id
        self.question = question
        self.chunks = retrieve(query=question, workspace_id=workspace_id)
        self.facts: dict[int, object] = {}  # fact id -> fact, from the Timeline tool
        self._left_out: set[int] = set()  # fact ids there was no room for
        self.not_read: list[str] = []
        self._page_facts: list = []
        with SessionLocal() as db:
            self.filenames = dict(db.query(Document.id, Document.filename).filter(Document.workspace_id == workspace_id).all())
            self.has_timeline = self._query(db).first() is not None
            self._load_page_facts(db)
        # "Full history", "all payments": the passages hold only some of them.
        # Added by code, as the model doesn't ask (see whole_case.py). Without a
        # Timeline this adds only the note that it is missing, which is the point.
        if asks_for_whole_case(question):
            year = year_asked(question)
            self.look_in_timeline(year, year)

    # ── The tools. Both return whether they found anything new. ───────────────

    def search(self, query: str) -> bool:
        known = {(c["document_id"], c["chunk_index"]) for c in self.chunks}
        found = retrieve(query=query, workspace_id=self.workspace_id)
        new = [c for c in found if (c["document_id"], c["chunk_index"]) not in known][:MAX_NEW_CHUNKS]
        self.chunks += new
        with SessionLocal() as db:
            self._load_page_facts(db)
        return bool(new)

    def look_in_timeline(self, from_year: int | None = None, to_year: int | None = None) -> bool:
        with SessionLocal() as db:
            facts = self._query(db).all()
            self.not_read = self._unread_documents(db)
        if from_year or to_year:
            facts = [f for f in facts if (d := _date(f)) and (from_year or 0) <= int(d[:4]) <= (to_year or 9999)]
        facts = [f for f in facts if f.id not in self.facts]
        kept = self._fitting(facts)
        self.facts.update((f.id, f) for f in kept)
        self._left_out = (self._left_out | {f.id for f in facts}) - self.facts.keys()
        return bool(kept)

    # ── What the model and the reader get ─────────────────────────────────────

    def messages(self, history: list[dict]) -> list[dict]:
        for c in self.chunks:
            c["filename"] = self.filenames.get(c["document_id"], "Document")
        return build_messages(
            question=self.question,
            context_chunks=self.chunks,
            history=history,
            notes=notes_by_page(self._page_facts),
            corrections=corrections_by_page(self._page_facts),
            timeline=self._timeline_text(),
        )

    def sources(self) -> list[dict]:
        """
        One source per page, holding every passage used from that page. Keeping only
        the first would sometimes hide the very passage the answer is based on.
        """
        corrections = corrections_by_page([*self._page_facts, *self.facts.values()])
        excerpts: dict[tuple[int, int], list[str]] = defaultdict(list)
        first_chunk: dict[tuple[int, int], int] = {}
        for c in self.chunks:
            key = (c["document_id"], c["page_number"])
            excerpts[key].append(c["text"][:EXCERPT_CHARS])
            first_chunk.setdefault(key, c["chunk_index"])
        for f in self.facts.values():
            excerpts[(f.document_id, f.page_number)].append(f.quote)

        pages = []
        for (document_id, page), texts in excerpts.items():
            source = {
                "document_id": document_id,
                "page_number": page,
                "chunk_index": first_chunk.get((document_id, page), 0),
                "filename": self.filenames.get(document_id, "Document"),
                "excerpt": "\n\n…".join(texts),
            }
            if found := corrections.get((document_id, page)):
                # A fact can be in both lists.
                source["corrections"] = [dict(x) for x in {tuple(c.items()): None for c in found}]
            pages.append(source)
        return pages

    # ── Helpers ───────────────────────────────────────────────────────────────

    def _query(self, db):
        return (
            db.query(
                Fact.id, Timeline.document_id, Fact.page_number, Fact.text, Fact.date, Fact.quote,
                Correction.text.label("correction_text"), Correction.date.label("correction_date"),
            )
            .join(Timeline, Fact.timeline_id == Timeline.id)
            .join(Document, Timeline.document_id == Document.id)
            .outerjoin(Correction, Correction.fact_id == Fact.id)
            .filter(Document.workspace_id == self.workspace_id)
            .order_by(Fact.id)
        )

    def _load_page_facts(self, db) -> None:
        """What the Timeline found out about who is meant on these pages, and what the user corrected there."""
        pages = {(c["document_id"], c["page_number"]) for c in self.chunks}
        facts = self._query(db).filter(
            Timeline.document_id.in_({d for d, _ in pages}), Fact.page_number.in_({p for _, p in pages})
        )
        self._page_facts = facts.all()

    def _unread_documents(self, db) -> list[str]:
        rows = (
            db.query(Document.filename, Timeline.status, Timeline.done_parts)
            .outerjoin(Timeline, Timeline.document_id == Document.id)
            .filter(Document.workspace_id == self.workspace_id)
            .order_by(Document.id)
        )
        return [f"{name} ({'read only in part' if done else 'not read'})" for name, status, done in rows if status != "ready"]

    def _fitting(self, facts: list) -> list:
        """
        As many facts as there is room for. Those with a date go first, as they
        make up the history; within each group, those closest to the question.
        """
        order = rank_by_words(self.question, [_text(f) for f in facts])
        rank = {i: position for position, i in enumerate(order)}
        by_use = sorted(range(len(facts)), key=lambda i: (_date(facts[i]) is None, rank.get(i, len(facts))))
        room = MAX_FACT_CHARS - sum(len(_line(f)) for f in self.facts.values())
        kept = []
        for i in by_use:
            room -= len(_line(facts[i]))
            if room < 0:
                break
            kept.append(facts[i])
        return kept

    def _timeline_text(self) -> str:
        if not self.facts and not self.not_read:
            return ""
        groups: dict[int, list] = defaultdict(list)
        for f in self.facts.values():
            groups[f.document_id].append(f)
        parts = [
            # The name once per file: repeated on every line, it would cost more than the facts.
            f"[{self.filenames.get(document_id, 'Document')}]\n"
            + "\n".join(_line(f) for f in sorted(facts, key=lambda f: (_date(f) is None, _date(f) or "", f.page_number)))
            for document_id, facts in groups.items()
        ]
        if not parts:
            parts.append("No facts found.")
        if self._left_out:
            parts.append(f"{len(self._left_out)} more facts did not fit here. Tell the user that the list is not complete.")
        if self.not_read:
            parts.append(
                f"Missing from the Timeline: {', '.join(self.not_read)}. Tell the user that facts from there may be "
                'missing, and that "Read document" in the Timeline tab adds them.'
            )
        return "\n\n".join(parts)


def _date(fact) -> str | None:
    return fact.correction_date if fact.correction_text else fact.date


def _text(fact) -> str:
    return fact.correction_text or fact.text


def _line(fact) -> str:
    by_user = " (corrected by the user)" if fact.correction_text else ""
    return f"- {_date(fact) or 'no date'} (Page {fact.page_number}): {_text(fact)}{by_user}"
