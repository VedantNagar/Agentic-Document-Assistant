"""
Who is "it"? Notes for the chat, taken from the Timeline's facts.

"It agreed to vacate" tempts a model to name whoever was mentioned last. The
Timeline read the whole page with that question in mind, so where it has read a
document, its result is put next to the passage.

Facts that the user corrected go there too, whatever they are about.
"""
import re
from collections import defaultdict
from collections.abc import Iterable

from app.core.timeline.extract import GENERIC_WORDS

# A sentence that starts by pointing back to somebody. "It is submitted that"
# and the like point to nobody.
_POINTS_BACK = re.compile(
    r"^\W*(?:(?:thereafter|later|then|however|subsequently|also)\W+)?"
    r"(?:he|she|they|the said \w+|it(?!\s+(?:is|was|has been|appears|seems)\b(?:\W+\w+){0,4}?\W+that\b))\b",
    re.I,
)

# Roles are not names. For "They removed the fence" the Timeline often writes
# "the respondents" as a guess, and a chat that is given the guess as a note
# trusts it: in the test of 2026-12-18 wrong answers rose from 4 to 7 of 20.
# So a reading that only names a role is not passed on; the chat then reads the
# passage itself, as without notes. A real name ("Omkar Constructions") is.
_PARTIES = {"petitioner", "respondent", "applicant", "appellant", "plaintiff", "defendant", "complainant", "accused"}

RULE = """9. A line starting with "Note:" was added after an earlier reading of the whole page. It is not \
part of the document, so never mention the note itself. Where it names who is meant, use that name. Where it says that the page does not \
tell who is meant, name nobody. Quote the sentence and say that the document does not make clear who \
is meant. That is the answer then: do not say that the information could not be found."""


CORRECTION_RULE = """10. A line starting with "Correction:" was written by the user after checking that page. Where it \
bears on the question, answer with what it says: it counts more than your own reading of the passage \
and more than earlier answers in this chat. Say that this is the user's correction. If the passage \
itself plainly says something different, for example another date, give both."""


def _subject(text: str, quote: str) -> list[str]:
    """
    What the fact puts in the place of "it": the words before the first one that
    is also in the quote. "Omkar Constructions | never repaid the loan".
    """
    in_quote = {w.lower() for w in re.findall(r"\w+", quote)}
    subject = []
    for word in re.findall(r"\w+", text):
        if word.lower() in ("the", "a", "an"):
            continue
        if word.lower() in in_quote:
            break
        subject.append(word)
    return subject


def _names_someone(words: list[str]) -> bool:
    return any(w[0].isupper() and w.lower() not in GENERIC_WORDS and w.lower().rstrip("s") not in _PARTIES for w in words)


def notes_by_page(facts: Iterable) -> dict[tuple[int, int], str]:
    """
    (document, page) -> the lines to show under the passage of that page.
    Takes objects with document_id, page_number, text and quote, and leaves out
    the sentences that the user corrected: see corrections_by_page.
    """
    facts = list(facts)
    corrected = {(f.document_id, f.page_number, f.quote) for f in facts if f.correction_text}
    lines: dict[tuple[int, int], list[str]] = defaultdict(list)
    for f in facts:
        if not _POINTS_BACK.match(f.quote) or (f.document_id, f.page_number, f.quote) in corrected:
            continue
        if "unnamed" in f.text.lower() or re.match(r"the said\b", f.text, re.I):
            meaning = "the page does not tell who is meant."
        elif _names_someone(_subject(f.text, f.quote)):
            meaning = f"means: {f.text}"
        else:
            # "The claim was rejected", "The authority rejected it": the reading
            # settled nothing, so there is nothing to pass on.
            continue
        lines[(f.document_id, f.page_number)].append(f'Note: "{f.quote}" {meaning}')
    return {page: "\n".join(dict.fromkeys(found)) for page, found in lines.items()}


def corrections_by_page(facts: Iterable) -> dict[tuple[int, int], list[dict]]:
    """(document, page) -> what the user corrected there. Also saved with the answer's sources."""
    found: dict[tuple[int, int], list[dict]] = defaultdict(list)
    for f in facts:
        if not f.correction_text:
            continue
        text = f.correction_text
        if f.correction_date != f.date:
            text += f" (Date: {f.correction_date or 'not known'})"
        found[(f.document_id, f.page_number)].append({"quote": f.quote, "text": text})
    return dict(found)
