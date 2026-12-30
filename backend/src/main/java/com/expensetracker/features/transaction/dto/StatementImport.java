package com.expensetracker.features.transaction.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

public final class StatementImport {
    private StatementImport() {}

    public record Entry(
            @NotBlank @Size(max = 200) String title,
            @NotNull @DecimalMin("0.01") @Digits(integer = 12, fraction = 2) BigDecimal amount,
            @NotNull LocalDate date,
            @NotNull @Pattern(regexp = "expense|income") String type,
            @Pattern(regexp = "[a-f0-9]{64}") String reference) {
        public CreateTransactionRequest request(String category) {
            return new CreateTransactionRequest(title, amount, category, date.toString(), type);
        }
    }

    public record Statement(@NotNull @Size(max = 1000) List<@NotNull @Valid Entry> entries) {}

    public record Suggestion(
            String category,
            String status,
            double score,
            boolean ready,
            String duplicate,
            String reversal) {}

    public record Preview(
            UUID requestId,
            LocalDate today,
            Map<String, List<String>> categories,
            List<Suggestion> suggestions) {}

    public record Reviewed(
            @Valid @NotNull Entry transaction,
            @NotBlank @Size(max = 40) String category,
            Boolean acceptDuplicate,
            Boolean remember) {}

    public record Confirmation(
            @NotNull UUID requestId,
            @NotEmpty @Size(max = 1000) List<@NotNull @Valid Reviewed> entries) {}

    public record Receipt(int count, int unsavedRules) {}
}
