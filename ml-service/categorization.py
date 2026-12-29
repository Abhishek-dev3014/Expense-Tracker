"""Batch inference shared by the API and offline evaluation."""

import re

import numpy as np
from text_processing import FEE, clean_text
from hindi import fold


# The service only suggests purchase purposes. Reject credit narrations even
# when they contain a familiar merchant (e.g. an airline refund).
CREDIT = re.compile(
    r"^\s*\[credit\]|(?<![\w\u0900-\u0963])(?:credited|cashback|refund(?:ed)?|reimbursed|reimbursement|income|"
    r"salary|र[िी]फ(?:ं|न्)ड|कैश\s*बैक|वेतन|सैलरी|आमदनी|कमाई|"
    r"(?:वापि?स|[wv]aa?p[ai]s)\s+(?:आय[ाेी]|आ[ईए]|मिल[ाेी]|aa?y[aei]|aayi|mil[aei])|"
    r"(?:rent|kiraa?ya|किराया|रेंट|भाडा|bhaa?da)\s+(?:mila|मिला))"
    r"(?![\w\u0900-\u0963])",
    re.I,
)


def categorize(vectorizer, model, descriptions, metadata):
    descriptions = list(descriptions)
    texts = [clean_text(text) for text in descriptions]
    scores = model.predict_proba(vectorizer.transform(texts))
    evidence = dict(vectorizer.transformer_list)["word"].transform(texts)
    results = []
    for index, probabilities in enumerate(scores):
        ranked = np.argsort(probabilities)[::-1]
        best, second = ranked[:2]
        accepted = bool(
            evidence[index].nnz
            and not CREDIT.search(fold(descriptions[index]))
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
