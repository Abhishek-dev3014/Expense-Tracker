package com.expensetracker.features.transaction.application;

import com.expensetracker.features.category.application.CategoryRuleService;
import com.expensetracker.features.category.application.CategoryService;
import com.expensetracker.features.transaction.domain.Transaction;
import com.expensetracker.features.transaction.dto.StatementImport.*;
import com.expensetracker.features.transaction.infrastructure.TransactionRepository;
import com.expensetracker.shared.error.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
public class StatementImportService {
    private static final double READY_SCORE = 0.65;
    private static final Pattern SALARY = Pattern.compile("(?iu)\\b(salary|payroll|वेतन|सैलरी)\\b");
    private final TransactionService transactions;
    private final TransactionRepository repository;
    private final CategoryService categories;
    private final CategoryRuleService rules;
    private final Clock clock;
    private final ObjectMapper mapper;

    private Map<String, List<String>> choices(String user) {
        return Map.of(
                "expense",
                categories.expenseChoices(user),
                "income",
                categories.incomeChoices(user));
    }

    private void identify(String user, Entry entry, Transaction tx) {
        if (entry.date().getYear() < 1900 || entry.date().getYear() > 9999)
            throw ApiException.badRequest("Choose a valid statement date.");
        if (entry.reference() != null)
            tx.setStatementReference(digest(user + ":" + entry.reference()));
    }

    public Preview preview(String user, Statement statement) {
        var entries = statement.entries();
        var today = LocalDate.now(clock);
        var options = choices(user);
        var rows =
                transactions.prepareBatch(
                        user, entries.stream().map(e -> e.request(null)).toList());
        for (int i = 0; i < rows.size(); i++) identify(user, entries.get(i), rows.get(i));
        var matches = StatementMatches.check(repository, user, rows, clock.getZone(), Set.of());
        var result = new ArrayList<Suggestion>();
        for (int i = 0; i < rows.size(); i++) {
            var tx = rows.get(i);
            var match = matches.get(i);
            String category = tx.getCategory(), status = tx.getCategoryStatus();
            if ("income".equals(tx.getType())) {
                boolean salary = SALARY.matcher(tx.getTitle()).find();
                category = salary ? "Salary" : "";
                status = salary ? "salary" : "needs_review";
            }
            if (!options.get(tx.getType()).contains(category)
                    || ("General".equals(category) && !"remembered".equals(status))) category = "";
            boolean trusted =
                    "remembered".equals(status)
                            || "salary".equals(status)
                            || ("predicted".equals(status) && tx.getAiConfidence() >= READY_SCORE);
            boolean ready =
                    trusted
                            && !category.isEmpty()
                            && !entries.get(i).date().isAfter(today)
                            && match.duplicate().isEmpty()
                            && match.reversal().isEmpty();
            result.add(
                    new Suggestion(
                            category,
                            status,
                            tx.getAiConfidence(),
                            ready,
                            match.duplicate(),
                            match.reversal()));
        }
        return new Preview(UUID.randomUUID(), today, options, result);
    }

    public Receipt confirm(String user, Confirmation batch) {
        var today = LocalDate.now(clock);
        var options = choices(user);
        var rows = new ArrayList<Transaction>();
        var key = "statement:" + user + ":" + batch.requestId();
        var fingerprint = digest(key + ":" + mapper.writeValueAsString(batch.entries()));
        var memories = new LinkedHashMap<String, Reviewed>();
        for (var item : batch.entries()) {
            var e = item.transaction();
            if (e.date().isAfter(today) || !options.get(e.type()).contains(item.category()))
                throw ApiException.badRequest("Check the selected dates and categories.");
            if (Boolean.TRUE.equals(item.remember())) {
                if (!"expense".equals(e.type()))
                    throw ApiException.badRequest("Only expense categories can be remembered.");
                var prior = memories.put(CategoryRuleService.normalize(e.title()), item);
                if (prior != null && !prior.category().equals(item.category()))
                    throw ApiException.badRequest("Choose one remembered category per merchant.");
            }
            var tx = transactions.make(user, e.type(), e.request(item.category()));
            identify(user, e, tx);
            tx.setId(digest(key + ":" + rows.size()).substring(0, 24));
            tx.setStatementFingerprint(fingerprint);
            rows.add(tx);
        }
        if (memories.size() > 25)
            throw ApiException.badRequest("Remember up to 25 merchants in one import.");
        for (var item : memories.values())
            rules.validate(user, item.transaction().title(), item.category());

        // Deterministic per-request IDs make retries safe even after a partial ordered insert.
        var saved = existing(user, rows, fingerprint);
        if (saved.size() == rows.size()) return new Receipt(rows.size(), 0);
        var matches = StatementMatches.check(repository, user, rows, clock.getZone(), saved);
        for (int i = 0; i < rows.size(); i++) {
            if (!saved.contains(rows.get(i).getId())
                    && !Boolean.TRUE.equals(batch.entries().get(i).acceptDuplicate())
                    && !matches.get(i).duplicate().isEmpty())
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "Another match was found. Check the statement again before importing.");
        }
        try {
            repository.insert(rows.stream().filter(row -> !saved.contains(row.getId())).toList());
        } catch (DuplicateKeyException race) {
            if (existing(user, rows, fingerprint).size() != rows.size())
                throw new ApiException(
                        HttpStatus.CONFLICT, "An import is in progress. Check your transactions.");
            return new Receipt(rows.size(), 0);
        }
        int failed = 0;
        for (var item : memories.values()) {
            try {
                rules.remember(user, item.transaction().title(), item.category());
            } catch (DataAccessException failure) {
                failed++;
            }
        }
        return new Receipt(rows.size(), failed);
    }

    private Set<String> existing(String user, List<Transaction> rows, String fingerprint) {
        var ids = new HashSet<String>();
        for (var saved :
                repository.findByUserAndIdIn(
                        user, rows.stream().map(Transaction::getId).toList())) {
            if (!fingerprint.equals(saved.getStatementFingerprint()))
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "This import was already used. Check your transactions.");
            ids.add(saved.getId());
        }
        return ids;
    }

    private static String digest(String text) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
