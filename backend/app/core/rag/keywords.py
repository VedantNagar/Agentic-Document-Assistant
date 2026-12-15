"""
Search by exact words, using BM25: the standard formula behind most search
engines before AI, and still hard to beat for names, amounts and section numbers.

Two ideas do most of the work:
  - A rare word says more than a common one. "Deshmukh" in a passage is a strong
    hint; "court" is in nearly every passage and means almost nothing.
  - Repeating a word helps less each time, and long passages are not favoured
    just because they contain more words.
"""

import math
import re
from collections import Counter
from functools import lru_cache

# Usual values for BM25. K1: how quickly repeating a word stops helping.
# B: how strongly long passages are held back.
K1 = 1.2
B = 0.75

# A number with its commas ("2,00,000", "1,000.50"), or a word. The last range
# is Devanagari, whose vowel signs Python does not count as letters.
_WORD = re.compile(r"\d[\d,]*(?:\.\d+)?|(?:[^\W\d_]|[\u0900-\u097F])+", re.UNICODE)

# Words that only make a sentence a question. They are rare in legal documents,
# so BM25 would mistake them for important ones.
_IGNORED = frozenset(
    "a an and are as at be been by can could did do does for from had has have how i in is it its "
    "me my of on or our please she he should tell that the their them there these they this those to "
    "was we were what when where which who whom whose why will with would you your".split()
)


def words(text: str) -> list[str]:
    """Split text into comparable words: lower case, and 2,00,000 equal to 200000."""
    found = (w.replace(",", "") for w in _WORD.findall(text.lower()))
    return [w for w in found if w not in _IGNORED]


# Counting is the slow part, and passages never change. Remembering the counts
# by the text itself means there is nothing to clear when a document is added
# or deleted. 20,000 passages take roughly 200 MB; the least recently used are
# dropped first.
@lru_cache(maxsize=20_000)
def _count(text: str) -> Counter:
    return Counter(words(text))


def rank_by_words(query: str, texts: list[str]) -> list[int]:
    """
    Positions of the texts that share a word with the query, best first.
    Texts without any of its words are left out.
    """
    wanted = set(words(query))
    if not wanted or not texts:
        return []

    counts = [_count(text) for text in texts]
    lengths = [sum(c.values()) for c in counts]
    average = sum(lengths) / len(lengths) or 1

    # How much each word is worth: the fewer texts contain it, the more.
    worth = {}
    for word in wanted:
        containing = sum(1 for c in counts if word in c)
        worth[word] = math.log(1 + (len(texts) - containing + 0.5) / (containing + 0.5))

    scores = {}
    for i, (count, length) in enumerate(zip(counts, lengths)):
        score = sum(
            worth[w] * count[w] * (K1 + 1) / (count[w] + K1 * (1 - B + B * length / average))
            for w in wanted
            if w in count
        )
        if score > 0:
            scores[i] = score
    return sorted(scores, key=scores.get, reverse=True)
