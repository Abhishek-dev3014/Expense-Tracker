package com.expensetracker.features.transaction.application;

import com.expensetracker.features.category.application.CategoryRuleService;
import com.expensetracker.features.transaction.domain.Transaction;
import com.expensetracker.features.transaction.infrastructure.TransactionRepository;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;

final class StatementMatches {
    private static final int DAYS = 2;

    private record Key(String merchant, BigDecimal amount, LocalDate day) {}

    private record Candidate(String reference, String source) {}

    record Match(String duplicate, String reversal) {}

    private final Map<String, String> references = new HashMap<>();
    private final Map<Key, List<Candidate>> candidates = new HashMap<>();
    private final ZoneId zone;

    private StatementMatches(ZoneId zone) {
        this.zone = zone;
    }

    static List<Match> check(
            TransactionRepository repository,
            String user,
            List<Transaction> rows,
            ZoneId zone,
            Set<String> alreadySaved) {
        if (rows.isEmpty()) return List.of();
        var index = new StatementMatches(zone);
        var dates = rows.stream().map(index::day).toList();
        var start = Collections.min(dates).minusDays(DAYS).atStartOfDay(zone).toInstant();
        var end = Collections.max(dates).plusDays(DAYS + 1).atStartOfDay(zone).toInstant();
        for (var saved : repository.statementCandidates(user, start, end)) {
            if (!alreadySaved.contains(saved.getId())) index.add(saved, index.source(saved));
        }
        var ids =
                rows.stream()
                        .map(Transaction::getStatementReference)
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList();
        if (!ids.isEmpty()) {
            for (var saved : repository.findByUserAndStatementReferenceIn(user, ids)) {
                if (!alreadySaved.contains(saved.getId()))
                    index.references.put(saved.getStatementReference(), index.source(saved));
            }
        }
        var duplicates = new ArrayList<String>();
        for (var row : rows) {
            duplicates.add(index.duplicate(row));
            index.add(row, "another row in this file");
        }
        var result = new ArrayList<Match>();
        // Check both directions only after all rows have been indexed.
        for (int i = 0; i < rows.size(); i++)
            result.add(new Match(duplicates.get(i), index.reversal(rows.get(i))));
        return result;
    }

    private LocalDate day(Transaction row) {
        return row.getDate().atZone(zone).toLocalDate();
    }

    private String source(Transaction row) {
        return row.getTitle() + " on " + day(row);
    }

    private Key key(Transaction row, int offset, boolean reverse) {
        String merchant =
                CategoryRuleService.normalize(row.getTitle())
                        .replaceAll("[^\\p{L}\\p{M}\\p{N}]", "");
        var amount = row.getAmount().stripTrailingZeros();
        return new Key(merchant, reverse ? amount.negate() : amount, day(row).plusDays(offset));
    }

    private void add(Transaction row, String source) {
        var ref = row.getStatementReference();
        if (ref != null) references.putIfAbsent(ref, source);
        var key = key(row, 0, false);
        if (!key.merchant().isEmpty())
            candidates.computeIfAbsent(key, k -> new ArrayList<>()).add(new Candidate(ref, source));
    }

    private String duplicate(Transaction row) {
        String ref = row.getStatementReference();
        if (ref != null && references.containsKey(ref))
            return "Same reference as " + references.get(ref);
        for (int offset = -DAYS; offset <= DAYS; offset++) {
            for (var c : candidates.getOrDefault(key(row, offset, false), List.of())) {
                if (ref == null || c.reference() == null)
                    return "Same merchant and amount as " + c.source();
            }
        }
        return "";
    }

    private String reversal(Transaction row) {
        for (int offset = -DAYS; offset <= DAYS; offset++) {
            if (candidates.containsKey(key(row, offset, true)))
                return "Opposite payment for the same merchant and amount";
        }
        return "";
    }
}
