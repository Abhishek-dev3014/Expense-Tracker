package com.expensetracker.features.transaction.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class QuickAdd {
    private QuickAdd() {}

    public static final int LIMIT = 12;

    public record Note(@NotBlank @Size(max = 1000) String text) {}

    public record Draft(
            String title, String amount, LocalDate date, String category, String categoryStatus) {}

    public record Preview(
            UUID requestId, LocalDate today, List<String> categories, List<Draft> expenses) {}

    // Confirmation deliberately has no account, income type, model score or raw sentence.
    public record Expense(
            @NotBlank @Size(max = 200) String title,
            @NotNull @DecimalMin("0.01") @Digits(integer = 12, fraction = 2) BigDecimal amount,
            @NotNull LocalDate date,
            @NotBlank @Size(max = 40) String category) {}

    public record Confirmation(
            @NotNull UUID requestId,
            @NotEmpty @Size(max = LIMIT) List<@NotNull @Valid Expense> expenses) {}
}
