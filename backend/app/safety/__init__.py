"""Return review candidates with offsets into the original, unmodified text."""
import json
from pathlib import Path
import re
import unicodedata

_ROOT = Path(__file__).parent / "lexicon"
_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_HIDDEN = frozenset("\u200b\u200c\u200d\u2060\ufeff")


def _terms(language):
    # JSON arrays are a strict subset of YAML.
    terms = json.loads((_ROOT / f"{language}.yml").read_text(encoding="utf-8"))
    for word in terms:
        yield unicodedata.normalize("NFC", word)


def _accusations():
    for word in _terms("en"):
        letters = [re.escape(letter) + "+" for letter in word if not letter.isspace()]
        yield re.compile(r"(?<!\w)" + r"\s*".join(letters) + r"(?:s)?(?!\w)", re.I)
    for word in _terms("bn"):
        yield re.compile(r"(?<![\w\u0980-\u09ff])" + re.escape(word)
                         + r"(?:দের|রা|কে|ের|টি|গুলো|র)?(?![\w\u0980-\u09ff])")


_RULES = [
    *(("accusation", pattern) for pattern in _accusations()),
    ("personal_data", re.compile(r"(?<!\d)(?:\+?88[ -]?)?0?1[3-9](?:[ -]?\d){8}(?!\d)")),
    ("personal_data", re.compile(r"[\w.+-]+@[\w.-]+\.\w+|(?:https?://|www\.)\S+", re.I)),
    ("naming", re.compile(r"\b(?:Mr|Mrs|Haji|Md|Traders|Enterprise)\.?\s+[A-Z]\w*|\b[A-Z]\w+ (?:& Sons|Traders|Enterprise)\b")),
    ("naming", re.compile(r"(?:জনাব|মোঃ|হাজী|ট্রেডার্স|এন্টারপ্রাইজ|ভাণ্ডার|স্টোর)\s+[\u0980-\u09ff]+")),
]


def scan_text(text: str) -> list[dict]:
    chars, indexes = [], []
    for index, char in enumerate(text):
        if char not in _HIDDEN:
            for unit in unicodedata.normalize("NFD", char):
                chars.append(unit)
                indexes.append(index)
    normalized = unicodedata.normalize("NFC", "".join(chars)).translate(_DIGITS)
    offsets = [0]
    for char in normalized:
        offsets.append(offsets[-1] + len(unicodedata.normalize("NFD", char)))
    results = []
    for category, pattern in _RULES:
        for match in pattern.finditer(normalized):
            start = indexes[offsets[match.start()]]
            end = indexes[offsets[match.end()] - 1] + 1
            results.append({"category": category, "term": text[start:end], "span": [start, end]})
    return sorted(results, key=lambda result: result["span"])
