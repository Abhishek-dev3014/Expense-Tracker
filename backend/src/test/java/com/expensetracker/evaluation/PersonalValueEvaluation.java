package com.expensetracker.evaluation;

import com.expensetracker.features.spendingreview.application.PersonalValueClassifier;
import com.expensetracker.features.spendingreview.application.PersonalValueClassifier.Example;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import tools.jackson.databind.json.JsonMapper;

/** Offline replay of the production classifier. Never connects to customer storage. */
public final class PersonalValueEvaluation {
    private static final List<String> LABELS = List.of("good", "fine", "improve");

    public record Review(
            String userId,
            String transactionId,
            String description,
            String value,
            String reviewedAt,
            boolean consented) {}

    public record Outcome(
            String expected, String predicted, String source, boolean seenDescription) {}

    public static List<Outcome> replay(List<Review> input, Instant testFrom) {
        var keys = new HashSet<String>();
        var users = new TreeMap<String, List<Review>>();
        for (var row : input) {
            if (!row.consented())
                throw new IllegalArgumentException("Every row must have evaluation consent");
            if (row.userId() == null
                    || row.userId().isBlank()
                    || row.transactionId() == null
                    || row.transactionId().isBlank()
                    || row.description() == null
                    || row.description().isBlank()
                    || row.description().length() > 500
                    || !LABELS.contains(row.value() == null ? "" : row.value()))
                throw new IllegalArgumentException("Invalid review schema or label");
            Instant.parse(row.reviewedAt());
            if (!keys.add(row.userId() + "\u0000" + row.transactionId()))
                throw new IllegalArgumentException(
                        "Duplicate transaction snapshot; provide one confirmed review per transaction");
            users.computeIfAbsent(row.userId(), ignored -> new ArrayList<>()).add(row);
        }
        var results = new ArrayList<Outcome>();
        var model = new PersonalValueClassifier();
        for (var reviews : users.values()) {
            reviews.sort(
                    Comparator.comparing((Review r) -> Instant.parse(r.reviewedAt()))
                            .thenComparing(Review::transactionId));
            var historyRows = new ArrayDeque<Review>();
            int offset = 0;
            while (offset < reviews.size()) {
                var instant = Instant.parse(reviews.get(offset).reviewedAt());
                int end = offset + 1;
                while (end < reviews.size()
                        && Instant.parse(reviews.get(end).reviewedAt()).equals(instant)) end++;
                var history =
                        historyRows.stream()
                                .map(r -> new Example(r.description(), r.value()))
                                .toList();
                if (!instant.isBefore(testFrom)) {
                    for (var target : reviews.subList(offset, end)) {
                        var prediction = model.predict(target.description(), history);
                        boolean seen =
                                history.stream()
                                        .anyMatch(
                                                r ->
                                                        PersonalValueClassifier.normalize(
                                                                        r.description())
                                                                .equals(
                                                                        PersonalValueClassifier
                                                                                .normalize(
                                                                                        target
                                                                                                .description())));
                        results.add(
                                new Outcome(
                                        target.value(),
                                        prediction.value(),
                                        prediction.source(),
                                        seen));
                    }
                }
                // Add the same-time batch only after all of its predictions were evaluated.
                for (var row : reviews.subList(offset, end)) {
                    historyRows.addLast(row);
                    if (historyRows.size() > 300) historyRows.removeFirst();
                }
                offset = end;
            }
        }
        return results;
    }

    public static Map<String, Object> metrics(List<Outcome> rows) {
        var report = new LinkedHashMap<String, Object>();
        int count = rows.size();
        long accepted = rows.stream().filter(r -> r.predicted() != null).count();
        long correct = rows.stream().filter(r -> r.expected().equals(r.predicted())).count();
        report.put("count", count);
        report.put("accuracy", count == 0 ? null : (double) correct / count);
        report.put("coverage", count == 0 ? null : (double) accepted / count);
        report.put("acceptedAccuracy", accepted == 0 ? null : (double) correct / accepted);
        double precision = 0, recall = 0, f1 = 0;
        var categories = new LinkedHashMap<String, Object>();
        for (String label : LABELS) {
            long support = rows.stream().filter(r -> label.equals(r.expected())).count();
            long predictions = rows.stream().filter(r -> label.equals(r.predicted())).count();
            long tp =
                    rows.stream()
                            .filter(r -> label.equals(r.expected()) && label.equals(r.predicted()))
                            .count();
            double p = predictions == 0 ? 0 : (double) tp / predictions;
            double r = support == 0 ? 0 : (double) tp / support;
            double f = p + r == 0 ? 0 : 2 * p * r / (p + r);
            categories.put(label, Map.of("precision", p, "recall", r, "f1", f, "support", support));
            precision += p;
            recall += r;
            f1 += f;
        }
        report.put("macroPrecision", count == 0 ? null : precision / 3);
        report.put("macroRecall", count == 0 ? null : recall / 3);
        report.put("macroF1", count == 0 ? null : f1 / 3);
        report.put("perRating", categories);
        // Evidence gate: all labels need evaluation support, not only the easiest label.
        boolean enough =
                LABELS.stream()
                        .allMatch(
                                l ->
                                        rows.stream().filter(r -> l.equals(r.expected())).count()
                                                >= 30);
        report.put(
                "targetPassed",
                enough
                        && (double) correct / count >= .9
                        && precision / 3 >= .9
                        && recall / 3 >= .9
                        && f1 / 3 >= .9
                        && (double) accepted / count >= .9);
        return report;
    }

    public static Map<String, Object> evaluate(List<Review> input, Instant testFrom) {
        var outcomes = replay(input, testFrom);
        var result = new LinkedHashMap<String, Object>();
        result.put("methodVersion", PersonalValueClassifier.VERSION);
        result.put("testFrom", testFrom.toString());
        result.put(
                "evaluatedUsers",
                input.stream()
                        .filter(r -> !Instant.parse(r.reviewedAt()).isBefore(testFrom))
                        .map(Review::userId)
                        .distinct()
                        .count());
        result.put("overall", metrics(outcomes));
        result.put(
                "newDescriptions",
                metrics(outcomes.stream().filter(r -> !r.seenDescription()).toList()));
        result.put(
                "repeatedDescriptions",
                metrics(outcomes.stream().filter(Outcome::seenDescription).toList()));
        result.put("productionReady", false);
        result.put(
                "limitations",
                List.of(
                        "Sequential personal-history replay; later predictions may use earlier test reviews after confirmation.",
                        "Classifier only: explicit rules and optional food guide are not scored.",
                        "No evidence about new users outside this cohort or causal spending improvements.",
                        "Snapshot data cannot reconstruct historical edits or deleted reviews; use an immutable consented evaluation export.",
                        "No automatic deployment or global model trained on personal judgments."));
        return result;
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 3)
            throw new IllegalArgumentException(
                    "Usage: PersonalValueEvaluation reviews.json testFromInstant report.json");
        var mapper = JsonMapper.builder().build();
        byte[] bytes = Files.readAllBytes(Path.of(args[0]));
        var rows = Arrays.asList(mapper.readValue(bytes, Review[].class));
        var result = evaluate(rows, Instant.parse(args[1]));
        result.put(
                "inputSha256",
                HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)));
        Files.writeString(
                Path.of(args[2]),
                mapper.writerWithDefaultPrettyPrinter().writeValueAsString(result) + "\n");
        System.out.println("Evaluation report written; no identifiers or descriptions included.");
    }
}
