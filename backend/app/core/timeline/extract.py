"""
Turn the pages of a document into a list of facts, with the help of an LLM.

Search finds the best few passages, which is not enough for "what is the full
history of this case?". So a document is read once from start to end, and what
was found is saved.
"""
import json
import logging
import re
from calendar import monthrange
from dataclasses import dataclass

from app.core.llm.client import AnswerTooLong, complete_patiently

logger = logging.getLogger(__name__)

# Groq's free tier allows 8,000 tokens a minute. A part of this size plus the
# answer stays below that, and a shorter text also makes the model miss less.
PART_CHARS = 9000

# The end of the page before a part, so the model can tell who "he" is when the
# name was mentioned just before the cut.
CONTEXT_CHARS = 1500

ATTEMPTS = 3

PROMPT = """You read one part of a legal case file and list every specific fact in it:
- events: notices, filings, hearings, orders, agreements, payments, deaths, transfers and so on
- amounts of money and what each is for
- people and organisations, and their role
- measurements, and claims or denials (always say who claims or denies)

Skip everything that could stand in any case file: general legal argument, standard phrases
("denied each and every allegation", "true to his knowledge and belief"), and earlier judgments
cited only as authority. Skip anything without a specific name, date, number or amount.
Give each fact once. Use only the text. Never add or work out anything yourself.

For each fact give:
- "page": the number of the page it is on
- "date": when it happened, as "YYYY-MM-DD", or "YYYY-MM" or "YYYY" if the text gives no more. \
null if the text gives no date for it. Dates such as 03.02.2021 are day first.
- "fact": one full sentence that can be understood on its own. Use names instead of "he", "it" \
or "the said party". If the text does not make clear who is meant, write "an unnamed person" or \
"an unnamed party" and do not guess.
- "quote": the exact words from that page that show it, copied without any change, at most 30 words

Reply with JSON only: {"facts": [{"page": 1, "date": null, "fact": "...", "quote": "..."}]}
If there is no specific fact, reply {"facts": []}."""


@dataclass
class Page:
    number: int
    text: str


@dataclass
class Part:
    pages: list[Page]
    context: str = ""


@dataclass
class ExtractedFact:
    page_number: int
    date: str | None
    text: str
    quote: str


def split_into_parts(pages: list[Page]) -> list[Part]:
    """Group whole pages up to PART_CHARS, so that every fact keeps its page number."""
    parts: list[Part] = []
    size = 0
    for i, page in enumerate(pages):
        if not parts or size + len(page.text) > PART_CHARS:
            parts.append(Part([], pages[i - 1].text[-CONTEXT_CHARS:] if i else ""))
            size = 0
        parts[-1].pages.append(page)
        size += len(page.text)
    return parts


def extract_facts(part: Part, filename: str) -> tuple[list[ExtractedFact], list[int]]:
    """The facts in one part, and the numbers of the pages that could not be read."""
    text = "\n\n".join(f"[Page {p.number}]\n{p.text}" for p in part.pages)
    if part.context:
        text = f"[Before this part. Only to understand who is meant; list no facts from here.]\n{part.context}\n\n{text}"
    messages = [
        {"role": "system", "content": PROMPT},
        {"role": "user", "content": f"File: {filename}\n\n{text}"},
    ]

    for attempt in range(1, ATTEMPTS + 1):
        try:
            raw = _parse(complete_patiently(messages))
        except AnswerTooLong:
            # Too many facts for one answer: read each half on its own.
            halves = _halves(part)
            if halves is None:
                break
            logger.info("Facts: the answer was too long, reading this part in two halves")
            (facts, unread), (more_facts, more_unread) = (extract_facts(half, filename) for half in halves)
            return facts + more_facts, unread + more_unread
        if raw is None:
            logger.warning(f"Facts: attempt {attempt} gave no valid JSON")
            continue
        facts = [f for f in (_check(item, part) for item in raw) if f]
        if len(facts) < len(raw):
            logger.info(f"Facts: kept {len(facts)} of {len(raw)}; the rest are standard phrases or not in the text")
        # Models sometimes give up and return nothing for a part full of dates.
        if raw or not re.search(r"\b(19|20)\d\d\b", text) or attempt == ATTEMPTS:
            return facts, []
    return [], [p.number for p in part.pages]


def _halves(part: Part) -> tuple[Part, Part] | None:
    if len(part.pages) < 2:
        return None
    middle = len(part.pages) // 2
    first, second = part.pages[:middle], part.pages[middle:]
    return Part(first, part.context), Part(second, first[-1].text[-CONTEXT_CHARS:])


def _parse(answer: str) -> list[dict] | None:
    # Models like to wrap JSON in ``` or a sentence, so take what is between the braces.
    start, end = answer.find("{"), answer.rfind("}")
    if start == -1 or end < start:
        return None
    # Scanned pages contain stray "\\" marks. Copied into a quote, one makes the
    # whole list invalid, so double every backslash that isn't a JSON escape.
    body = re.sub(r'\\(["\\/bfnrt]|u[0-9a-fA-F]{4})|\\', lambda m: m.group(0) if m.group(1) else "\\\\", answer[start : end + 1])
    try:
        facts = json.loads(body, strict=False)["facts"]
    except (ValueError, KeyError, TypeError):
        return None
    return [f for f in facts if isinstance(f, dict)] if isinstance(facts, list) else None


def _words(text: str) -> list[str]:
    return re.findall(r"\w+", text.lower())


def _is_on(quote: list[str], page: Page) -> bool:
    words = _words(page.text)
    if f" {' '.join(quote)} " in f" {' '.join(words)} ":
        return True
    # Scanned pages are full of reading errors, which models correct while
    # copying, so nearly all words are enough. Not for short quotes: a few
    # common words are found on any page.
    known = set(words)
    return len(quote) >= 6 and sum(w in known for w in quote) >= 0.85 * len(quote)


def _check(item: dict, part: Part) -> ExtractedFact | None:
    """
    Keep a fact only if its quote really is in the text. A made-up event in a
    list of dates would look just as real as the others.
    """
    text, quote = item.get("fact"), item.get("quote")
    if not isinstance(text, str) or not isinstance(quote, str) or not text.strip():
        return None
    words = _words(quote)
    if not words:
        return None

    # The page the model named first; if the quote is on another one, use that.
    pages = sorted(part.pages, key=lambda p: str(p.number) != str(item.get("page")))
    page = next((p for p in pages if _is_on(words, p)), None)
    if page is None:
        return None
    date = _date(item.get("date"), part)
    if date is None and not _is_specific(text, quote):
        return None
    return ExtractedFact(page.number, date, text.strip(), quote.strip())


# Capitalised in any case file, so they don't make a sentence specific.
GENERIC_WORDS = set(
    "learned counsel advocate petitioner petitioners respondent respondents applicant applicants appellant "
    "appellants plaintiff plaintiffs defendant defendants deponent court courts hon ble honble honourable "
    "bench judge lord lordship lordships state government authority authorities constitution india indian "
    "article articles section sections act rule rules order the this that it in on and of for a an i".split()
)


def _has_name(text: str) -> bool:
    # The first word of a sentence is capitalised anyway.
    inside = re.findall(r"(?<![.!?])\s+([A-Z][\w]*)", text)
    return any(word.lower() not in GENERIC_WORDS for word in inside)


def _is_specific(text: str, quote: str) -> bool:
    """
    Is this undated fact about this case, or a phrase found in any case file?

    Told to leave standard phrases out, models still list them by the dozen and
    bury the real facts. So the quote must have a number or a name in it.
    "He refused to hand it over" has neither, but is kept: somebody did something.
    "It" also begins standard phrases ("It is submitted that"), so there the
    model must have worked out who is meant.
    """
    numbers = re.sub(r"\b(article|section|rule|order)s?\s+\d+\w*", "", quote, flags=re.I)
    if re.search(r"\d", numbers) or _has_name(quote):
        return True
    if re.search(r"\bunnamed\b", text) or re.match(r"(he|she|they|the said)\b", quote, re.I):
        return True
    return bool(re.search(r"\b(he|she|it|they|said)\b(?! is (further )?(submitted|well settled))", quote, re.I)) and _has_name(text)


def is_date(value: str) -> bool:
    """A date that exists, as "2021-03-19", "2021-03" or "2021"."""
    match = re.fullmatch(r"([12][0-9]{3})(?:-([0-9]{2})(?:-([0-9]{2}))?)?", value)
    if not match:
        return False
    year, month, day = match.groups()
    if month and not 1 <= int(month) <= 12:
        return False
    return not day or 1 <= int(day) <= monthrange(int(year), int(month))[1]


def _date(value: object, part: Part) -> str | None:
    """A date in the right form whose year appears in the text, or None."""
    date = str(value or "").strip()
    if not is_date(date):
        return None
    year = date[:4]
    text = part.context + " ".join(p.text for p in part.pages)
    # "2021", or "21" at the end of a short date such as 3.2.21
    if not re.search(rf"(?<!\d){year}(?!\d)|[./-]{year[2:]}(?!\d)", text):
        return None
    return date
