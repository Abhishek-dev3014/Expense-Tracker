package com.expensetracker.features.transaction.api;

import com.expensetracker.features.transaction.application.StatementImportService;
import com.expensetracker.features.transaction.dto.StatementImport.*;
import com.expensetracker.features.user.domain.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/transactions/import")
public class StatementImportController {
    private final StatementImportService imports;

    @PostMapping("/preview")
    public Preview preview(
            @AuthenticationPrincipal User user, @Valid @RequestBody Statement statement) {
        return imports.preview(user.getId(), statement);
    }

    @PostMapping("/confirm")
    public Receipt confirm(
            @AuthenticationPrincipal User user, @Valid @RequestBody Confirmation batch) {
        return imports.confirm(user.getId(), batch);
    }
}
