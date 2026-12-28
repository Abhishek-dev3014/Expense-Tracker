package com.expensetracker.features.transaction.api;

import com.expensetracker.features.transaction.application.QuickAddService;
import com.expensetracker.features.transaction.dto.QuickAdd;
import com.expensetracker.features.user.domain.User;
import jakarta.validation.Valid;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/transactions/quick-add")
public class QuickAddController {
    private final QuickAddService quickAdd;

    @PostMapping("/preview")
    public QuickAdd.Preview preview(
            @AuthenticationPrincipal User user, @Valid @RequestBody QuickAdd.Note note) {
        return quickAdd.preview(user.getId(), note.text());
    }

    @PostMapping("/confirm")
    public Map<String, Object> confirm(
            @AuthenticationPrincipal User user, @Valid @RequestBody QuickAdd.Confirmation batch) {
        quickAdd.confirm(user.getId(), batch);
        return Map.of("requestId", batch.requestId(), "count", batch.expenses().size());
    }
}
