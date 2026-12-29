"""Keep related descriptions together during category evaluation."""

from dataclasses import replace

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.neighbors import NearestNeighbors

from training.corpus import fingerprint
from training.seed import hindi_groups


def cluster_families(records):
    """Keep exact and >=0.85 cosine-similar narration families in one split.

    Connected components are label blind; chaining is intentionally conservative.
    This reduces template leakage but does not guarantee unseen-merchant testing.
    """
    families = sorted({r.group for r in records})
    parent = list(range(len(families)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    # Join the three renderings *before* the similarity pass. A rendering can
    # also match an existing English seed or a second multilingual row.
    group_index = {name: i for i, name in enumerate(families)}
    by_text = {row.text: group_index[row.group] for row in records}
    for _, variants in hindi_groups():
        indices = [by_text[t] for t in variants if t in by_text]
        for i, j in zip(indices, indices[1:]):
            a, b = root(i), root(j)
            parent[max(a, b)] = min(a, b)

    matrix = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5)).fit_transform(families)
    neighbours = NearestNeighbors(metric="cosine", algorithm="brute").fit(matrix)
    for offset in range(0, len(families), 128):
        rows = neighbours.radius_neighbors(matrix[offset : offset + 128], radius=0.15, return_distance=False)
        for i, matches in enumerate(rows, offset):
            for j in matches:
                a, b = root(i), root(int(j))
                parent[max(a, b)] = min(a, b)
    group = {s: fingerprint(families[root(i)])[:20] for i, s in enumerate(families)}
    return [replace(r, group=group[r.group]) for r in records]


def folds(records):
    labels = [r.label for r in records]
    groups = [r.group for r in records]
    return list(StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42).split(labels, labels, groups))


def split(records):
    labels = [r.label for r in records]
    partitions = folds(records)
    test = set(partitions[0][1])
    validation = set(partitions[1][1])
    train = set(range(len(records))) - test - validation
    parts = [[records[i] for i in sorted(indices)] for indices in (train, validation, test)]
    group_sets = [{r.group for r in part} for part in parts]
    if any(group_sets[i] & group_sets[j] for i, j in ((0, 1), (0, 2), (1, 2))):
        raise ValueError("Group leakage detected")
    if set(r.label for r in parts[0]) != set(labels):
        raise ValueError("Insufficient independent groups to train every category")
    return parts
