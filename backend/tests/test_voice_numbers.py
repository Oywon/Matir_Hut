"""Independent Python reference for the shared Bangla transcripts."""

import json
import re
import unicodedata
from decimal import Decimal
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def normal(s):
    return unicodedata.normalize("NFC", s)


WORDS = {
    normal(word): i for i, word in enumerate(json.loads((ROOT / "src/voice-words.json").read_text("utf8")))
}
WORDS.update({normal("দেড়"): 1.5, normal("আড়াই"): 2.5})
SCALES = {"কোটি": 10000000, "লাখ": 100000, "হাজার": 1000, "শ": 100}
FRACTIONS = {normal("সাড়ে"): 0.5, normal("সওয়া"): 0.25, "পৌনে": -0.25}


def amount(s):
    tokens = []
    for word in s.split():
        match = re.fullmatch("(.+)শ(?:ো|ত)?", word)
        if word not in WORDS and match:
            tokens.extend((match[1], "শ"))
        else:
            tokens.append(word)
    if not tokens:
        raise ValueError
    if tokens[0] in FRACTIONS:
        if len(tokens) != 2:
            raise ValueError
        return amount(tokens[1]) + FRACTIONS[tokens[0]]
    if "দশমিক" in tokens:
        i = tokens.index("দশমিক")
        digits = [WORDS.get(w, w) for w in tokens[i + 1 :]]
        if not digits or not all(re.fullmatch(r"\d", str(n)) for n in digits):
            raise ValueError
        return amount(" ".join(tokens[:i])) + float("0." + "".join(map(str, digits)))
    total = 0
    current = None
    last = 10**12
    for word in tokens:
        if word in SCALES:
            if not current or SCALES[word] >= last:
                raise ValueError
            last = SCALES[word]
            total += last * current
            current = None
        else:
            if current is not None:
                raise ValueError
            current = WORDS[word] if word in WORDS else float(word)
            if not 0 <= current < last:
                raise ValueError
    value = total + (current or 0)
    if value <= 0:
        raise ValueError
    return value


def parse_quantity_price(phrase):
    try:
        text = normal(phrase).replace("ton", "টন").replace("kg", "কেজি").replace("taka", "টাকা")
        per = "প্রতি কেজি" in text
        text = text.replace("প্রতি কেজি", "").strip()
        result = {}
        q = re.match(r"(.+?) (কেজি|টন|মণ)(?: |$)", text)
        if q:
            result["kg"] = float(
                Decimal(str(amount(q[1]))) * Decimal({"মণ": "37.3242", "টন": "1000", "কেজি": "1"}[q[2]])
            )
            text = text[q.end() :]
            if not text:
                return result
        price = re.fullmatch(r"(.+) টাকা(?: (.+) পয়সা)?", text)
        if price:
            result["price"] = amount(price[1]) + (amount(price[2]) / 100 if price[2] else 0)
            if not per and (q or result["price"] >= 1000):
                result["clarify"] = True
            return result
        if not q:
            return {"value": amount(text)}
    except (KeyError, ValueError):
        return None


@pytest.mark.parametrize(
    "phrase,expected", json.loads((ROOT / "tests/fixtures/bn_numbers.json").read_text("utf8"))
)
def test_numbers(phrase, expected):
    assert parse_quantity_price(phrase) == expected
