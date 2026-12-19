"""
Does a question need the whole case, not a few passages?

"Give me the full history" finds 12 short passages, and the model lists the
dates in those as if they were all (6 of 11 in the test of 2026-12-19). The
Timeline has every dated fact. The agent could fetch them, but in that test it
never chose to: a model that thinks it has enough doesn't ask for more.

So plain words decide. It costs no request and does the same every time. A
question it misses still gets an honest answer, because the prompt forbids
calling a list complete without the Timeline (rule 4 in prompt.py).
"""
import re

_WHOLE_CASE = re.compile(
    r"\b(?:"
    r"histor(?:y|ies)|chronolog\w*|timeline|sequence of events|course of events|"
    r"what (?:all )?(?:has )?happened|so far|from (?:the )?(?:start|beginning)|step by step|"
    r"(?:important|key|main|relevant) (?:dates|events|steps|facts)|"
    r"list(?:s|ing)?|"
    # "all the dates", "every payment", "each hearing": not "did all parties agree"
    r"(?:all|every|each)(?: \w+){0,2} (?:dates?|events?|payments?|amounts?|sums?|hearings?|orders?|"
    r"steps?|facts?|deadlines?|notices?|instalments?|transactions?)"
    r")\b",
    re.I,
)

_ONE_YEAR = re.compile(r"\b(?:in|during|of|for)(?: the year)? ((?:19|20)\d\d)\b", re.I)


def asks_for_whole_case(question: str) -> bool:
    return bool(_WHOLE_CASE.search(question))


def year_asked(question: str) -> int | None:
    """'What happened in 2021?' -> 2021, so a long case fits. Two years named: no limit."""
    years = set(_ONE_YEAR.findall(question))
    return int(years.pop()) if len(years) == 1 else None
