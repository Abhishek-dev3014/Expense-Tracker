package com.expensetracker.evaluation;

import static org.assertj.core.api.Assertions.*;

import com.expensetracker.evaluation.PersonalValueEvaluation.Review;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;

class PersonalValueEvaluationTest {
    private Review row(String user, String id, String value, String time) {
        return new Review(user, id, "milk", value, time, true);
    }

    @Test
    void excludesFutureReviewsSelfAndOtherAccounts() {
        var time = Instant.parse("2026-10-10T00:00:00Z");
        var results =
                PersonalValueEvaluation.replay(
                        List.of(
                                row("a", "1", "good", time.toString()),
                                row("a", "2", "good", "2026-10-11T00:00:00Z"),
                                row("b", "3", "improve", "2026-10-09T00:00:00Z")),
                        time);
        assertThat(results).hasSize(2);
        assertThat(results.getFirst().predicted()).isNull();
        assertThat(results.getLast().predicted()).isEqualTo("good");
        assertThat(results.getFirst().seenDescription()).isFalse();
        assertThat(results.getLast().seenDescription()).isTrue();
    }

    @Test
    void simultaneousReviewsCannotTeachEachOther() {
        var time = Instant.parse("2026-10-10T00:00:00Z");
        assertThat(
                        PersonalValueEvaluation.replay(
                                List.of(
                                        row("a", "1", "good", time.toString()),
                                        row("a", "2", "good", time.toString())),
                                time))
                .allSatisfy(r -> assertThat(r.predicted()).isNull());
    }

    @Test
    void rejectsDuplicateAndUnconsentedInput() {
        var time = Instant.parse("2026-10-10T00:00:00Z");
        var row = row("a", "1", "good", time.toString());
        assertThatThrownBy(() -> PersonalValueEvaluation.replay(List.of(row, row), time))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(
                        () ->
                                PersonalValueEvaluation.replay(
                                        List.of(
                                                new Review(
                                                        "a",
                                                        "1",
                                                        "milk",
                                                        "good",
                                                        time.toString(),
                                                        false)),
                                        time))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void usesOnlyTheMostRecentThreeHundredReviews() {
        var start = Instant.parse("2026-10-01T00:00:00Z");
        var rows = new ArrayList<Review>();
        rows.add(row("a", "old-conflict", "improve", start.toString()));
        for (int i = 1; i <= 300; i++)
            rows.add(row("a", "review-" + i, "good", start.plusSeconds(i).toString()));
        var testFrom = start.plusSeconds(301);
        rows.add(row("a", "target", "good", testFrom.toString()));
        var result = PersonalValueEvaluation.replay(rows, testFrom);
        assertThat(result).hasSize(1);
        assertThat(result.getFirst().predicted()).isEqualTo("good");
    }

    @Test
    void reportsAbstentionAsMissAndPreventsSingleClassPassing() {
        var rows =
                List.of(
                        new PersonalValueEvaluation.Outcome(
                                "good", "good", "personal_history", true),
                        new PersonalValueEvaluation.Outcome(
                                "improve", null, "needs_review", false));
        var metrics = PersonalValueEvaluation.metrics(rows);
        assertThat(metrics.get("accuracy")).isEqualTo(0.5);
        assertThat(metrics.get("coverage")).isEqualTo(0.5);
        assertThat(metrics.get("acceptedAccuracy")).isEqualTo(1.0);
        assertThat(metrics.get("targetPassed")).isEqualTo(false);
        assertThat(PersonalValueEvaluation.metrics(List.of()).get("accuracy")).isNull();
    }
}
