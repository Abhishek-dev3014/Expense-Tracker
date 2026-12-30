"""Batch inference shared by the API and offline evaluation."""

import re

import numpy as np
from text_processing import FEE, clean_text
from hindi import fold


# The service only suggests purchase purposes. Reject credit narrations even
# when they contain a familiar merchant (e.g. an airline refund).
CREDIT = re.compile(
    r"^\s*\[credit\]|^\s*(?:upi|imps|neft)[/: -]+(?:rev|cr|rfd)\b|"
    r"(?<![\w\u0900-\u0963])(?:credited|cashback|refund(?:ed)?|reversed|reversal|reimbursed|reimbursement|income|"
    r"salary|र[िी]फ(?:ं|न्)ड|कैश\s*बैक|वेतन|सैलरी|आमदनी|कमाई|"
    r"(?:वापि?स|[wv]aa?p[ai]s)\s+(?:आय[ाेी]|आ[ईए]|मिल[ाेी]|aa?y[aei]|aayi|mil[aei])|"
    r"(?:rent|kiraa?ya|किराया|रेंट|भाडा|bhaa?da)\s+(?:mila|मिला))"
    r"(?![\w\u0900-\u0963])",
    re.I,
)
TRANSFER = re.compile(r"\b(?:transfer(?:red)?|sent|remitted)\s+to\b|ट्रांसफर", re.I)
# A payment processor does not identify a purchase. A bare hotel brand
# can resemble produce, and some transliterated given names denote foods.
AMBIGUOUS = re.compile(
    r"(?:amazon pay(?: gro(?:up)?| india\w*| balance| wallet)?|google (?:pay|india(?: d\w*)?)|"
    r"swiggy\s*in(?:s(?:t(?:a(?:nt)?)?)?)?|"
    r"apple media(?: s\w*)?|lemon tree|web|"
    r"(?:butter|milk|sugar|tea|rice|apple|orange|lotus) (?:lal|kumar|singh|sharma|devi|rao|patel|shah))"
)


def categorize(vectorizer, model, descriptions, metadata):
    descriptions = list(descriptions)
    texts = [clean_text(text) for text in descriptions]
    matrix = vectorizer.transform(texts)
    scores = model.predict_proba(matrix)
    # FeatureUnion concatenates fitted vocabularies in declaration order.
    # Require a whole word or a known concept. Character fragments alone
    # cannot authorize a suggestion, including for older two-branch models.
    evidence = np.zeros(len(texts), dtype=bool)
    offset = 0
    for name, transformer in vectorizer.transformer_list:
        end = offset + len(transformer.vocabulary_)
        if name in ("word", "concept"):
            evidence |= np.diff(matrix[:, offset:end].indptr) > 0
        offset = end
    results = []
    for index, probabilities in enumerate(scores):
        ranked = np.argsort(probabilities)[::-1]
        best, second = ranked[:2]
        accepted = bool(
            evidence[index]
            and not AMBIGUOUS.fullmatch(texts[index])
            and not CREDIT.search(fold(descriptions[index]))
            and not (TRANSFER.search(descriptions[index]) and not FEE.search(texts[index]))
            # An ATM withdrawal or a card repayment is not evidence of a fee.
            and (model.classes_[best] != "Bank Fees" or FEE.search(texts[index]))
            and probabilities[best] >= metadata["min_confidence"]
            and probabilities[best] - probabilities[second] >= metadata["min_margin"]
        )
        results.append(
            {
                "predicted_category": str(model.classes_[best]) if accepted else "General",
                "confidence": float(probabilities[best]) if accepted else 0.0,
                "needs_review": not accepted,
                "model_version": metadata["model_version"],
            }
        )
    return results
