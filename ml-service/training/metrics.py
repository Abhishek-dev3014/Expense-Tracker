"""Metrics count abstentions as errors and expose coverage separately."""
import math
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix


def wilson(correct, total):
    if not total:
        return None
    z = 1.96
    p = correct / total
    center = p + z * z / (2 * total)
    delta = z * math.sqrt(p * (1 - p) / total + z * z / (4 * total * total))
    denominator = 1 + z * z / total
    return [max(0, (center - delta) / denominator), min(1, (center + delta) / denominator)]


def metrics(expected, predicted, labels):
    if not expected:
        return {"count": 0, "accuracy": None, "macro_precision": None, "macro_recall": None, "macro_f1": None,
                "coverage": None, "accepted_accuracy": None, "accuracy_interval_95": None}
    report = classification_report(expected, predicted, labels=labels, output_dict=True, zero_division=0)
    accepted = [(y, p) for y, p in zip(expected, predicted) if p != "General"]
    correct = sum(y == p for y, p in zip(expected, predicted))
    return {"count": len(expected), "accuracy": accuracy_score(expected, predicted),
            "macro_precision": report["macro avg"]["precision"], "macro_recall": report["macro avg"]["recall"],
            "macro_f1": report["macro avg"]["f1-score"], "coverage": len(accepted) / len(expected),
            "accepted_accuracy": sum(y == p for y, p in accepted) / len(accepted) if accepted else None,
            "accuracy_interval_95": wilson(correct, len(expected)), "per_category": {label: report[label] for label in labels},
            "confusion_labels": labels + ["General"],
            "confusion_matrix": confusion_matrix(expected, predicted, labels=labels + ["General"]).tolist()}


def quality_gate(result, minimum_per_class=20):
    return (result["count"] > 0
            and all(result[name] is not None and result[name] >= 0.90
                    for name in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "coverage"))
            and all(v["support"] >= minimum_per_class for v in result["per_category"].values()))
