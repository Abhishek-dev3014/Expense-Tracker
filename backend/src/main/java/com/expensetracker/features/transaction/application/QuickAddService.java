package com.expensetracker.features.transaction.application;

import com.expensetracker.features.category.application.CategoryService;
import com.expensetracker.features.transaction.domain.Transaction;
import com.expensetracker.features.transaction.dto.CreateTransactionRequest;
import com.expensetracker.features.transaction.dto.QuickAdd;
import com.expensetracker.features.transaction.infrastructure.TransactionRepository;
import com.expensetracker.shared.error.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
public class QuickAddService {
    private final TransactionService transactions;
    private final TransactionRepository repository;
    private final CategoryService categories;
    private final Clock clock;
    private final ObjectMapper mapper;

    public QuickAdd.Preview preview(String user, String text) {
        var today = LocalDate.now(clock);
        var items = QuickAddParser.parse(text, today);
        var choices = categories.expenseChoices(user);
        var suggested = transactions.prepareBatch(user, items);
        var drafts = new ArrayList<QuickAdd.Draft>();
        for (int i = 0; i < items.size(); i++) {
            var item = items.get(i);
            var tx = suggested.get(i);
            boolean known = choices.contains(tx.getCategory());
            drafts.add(
                    new QuickAdd.Draft(
                            item.title(),
                            item.amount().toPlainString(),
                            item.date() == null ? null : LocalDate.parse(item.date()),
                            known ? tx.getCategory() : "General",
                            known ? tx.getCategoryStatus() : "needs_review"));
        }
        return new QuickAdd.Preview(UUID.randomUUID(), today, choices, drafts);
    }

    public void confirm(String user, QuickAdd.Confirmation batch) {
        var today = LocalDate.now(clock);
        var choices = categories.expenseChoices(user);
        var docs = new ArrayList<Transaction>();
        var key = "quick-add:" + user + ":" + batch.requestId();
        var fingerprint = digest(key + ":" + mapper.writeValueAsString(batch.expenses()));
        // Validate the entire batch before writing. Save reviewed values without re-running ML.
        for (var item : batch.expenses()) {
            if (item.date().isAfter(today) || item.date().getYear() < 1)
                throw ApiException.badRequest("Choose an expense date up to today.");
            if (!choices.contains(item.category()))
                throw ApiException.badRequest("Choose one of your expense categories.");
            var tx =
                    transactions.make(
                            user,
                            "expense",
                            new CreateTransactionRequest(
                                    item.title(),
                                    item.amount(),
                                    item.category(),
                                    item.date().toString(),
                                    "expense"));
            tx.setId(digest(key + ":" + docs.size()).substring(0, 24));
            tx.setQuickAddFingerprint(fingerprint);
            docs.add(tx);
        }

        // Ordered inserts may have committed a prefix before a lost response. On retry, verify
        // that prefix and insert only the missing rows. Never replace a subsequently edited row.
        try {
            repository.insert(docs);
        } catch (DuplicateKeyException duplicate) {
            for (var doc : docs) {
                var existing = repository.findByIdAndUser(doc.getId(), user);
                if (existing.isEmpty()) {
                    try {
                        repository.insert(doc);
                        continue;
                    } catch (DuplicateKeyException concurrentRetry) {
                        existing = repository.findByIdAndUser(doc.getId(), user);
                    }
                }
                if (existing.isEmpty()
                        || !fingerprint.equals(existing.get().getQuickAddFingerprint()))
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "This review has already been used. Check Transactions before adding more.");
            }
        }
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
