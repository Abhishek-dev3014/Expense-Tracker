package com.expensetracker.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.expensetracker.features.recurring.application.RecurringService;
import com.expensetracker.features.transaction.domain.Transaction;
import de.bwaldvogel.mongo.MongoServer;
import de.bwaldvogel.mongo.backend.memory.MemoryBackend;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.*;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "spring.config.import=",
            "spring.profiles.active=prod",
            "FRONTEND_URL=https://app.example.com",
            "app.time-zone=UTC",
            "app.ml-timeout=50ms",
            "app.ml-service-url=http://127.0.0.1:1"
        })
@AutoConfigureMockMvc
class ApiIntegrationTest {
    static final String SECRET = "migration-test-secret-only-not-for-production";
    static final MongoServer DATABASE = new MongoServer(new MemoryBackend());
    static final java.net.InetSocketAddress ADDRESS = DATABASE.bind();

    static {
        // Existing Mongoose deployments already own these index names.
        try (var client =
                com.mongodb.client.MongoClients.create(
                        "mongodb://127.0.0.1:" + ADDRESS.getPort())) {
            var database = client.getDatabase("migration-test");
            database.getCollection("users")
                    .createIndex(
                            new Document("email", 1),
                            new com.mongodb.client.model.IndexOptions()
                                    .name("email_1")
                                    .unique(true));
            database.getCollection("splitrequests").createIndex(new Document("toEmail", 1));
        }
    }

    @DynamicPropertySource
    static void config(DynamicPropertyRegistry registry) {
        registry.add(
                "spring.mongodb.uri",
                () -> "mongodb://127.0.0.1:" + ADDRESS.getPort() + "/migration-test");
        registry.add("app.jwt-secret", () -> SECRET);
    }

    @org.springframework.beans.factory.annotation.Value("${local.server.port}")
    int port;

    @Autowired com.expensetracker.features.analytics.application.AnalyticsPlanningService planning;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired MongoTemplate mongo;
    @Autowired RecurringService recurring;

    @BeforeEach
    void clean() {
        for (String collection :
                List.of(
                        "users",
                        "transactions",
                        "categories",
                        "categoryrules",
                        "analyticscoverage",
                        "insightfeedback",
                        "spendingpreferences",
                        "spendingvaluerules",
                        "budgets",
                        "goals",
                        "recurringtransactions",
                        "splitrequests")) mongo.remove(new Query(), collection);
    }

    @AfterAll
    static void stopDatabase() {
        DATABASE.shutdownNow();
    }

    JsonNode call(MockHttpServletRequestBuilder request, String token, Object body, int status)
            throws Exception {
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null)
            request.contentType("application/json").content(json.writeValueAsString(body));
        var response =
                mvc.perform(request).andExpect(status().is(status)).andReturn().getResponse();
        return json.readTree(response.getContentAsString());
    }

    String signup(String email) throws Exception {
        return call(
                        post("/api/auth/signup"),
                        null,
                        Map.of("name", "Test User", "email", email, "password", "test-password"),
                        201)
                .get("token")
                .asString();
    }

    JsonNode expense(String token, String title, String category, int amount, String date)
            throws Exception {
        return call(
                post("/api/expense"),
                token,
                Map.of("title", title, "category", category, "amount", amount, "date", date),
                201);
    }

    String userId(String token) throws Exception {
        return call(get("/api/auth/profile"), token, null, 200).get("_id").asString();
    }

    @Test
    void statementPreviewScopesMatchesAndConfirmationRetriesToOneAccount() throws Exception {
        String preview = "/api/transactions/import/preview",
                confirm = "/api/transactions/import/confirm";
        var token = signup("a@statement.test");
        var other = signup("b@statement.test");
        var salary =
                Map.of(
                        "title",
                        "March Salary",
                        "date",
                        "2025-03-31",
                        "amount",
                        "40000",
                        "type",
                        "income");
        var purchase =
                Map.of(
                        "title",
                        "Cafe",
                        "date",
                        "2025-03-01",
                        "amount",
                        "82.05",
                        "type",
                        "expense",
                        "reference",
                        "a".repeat(64));
        var different = new HashMap<>(purchase);
        different.put("reference", "b".repeat(64));
        var reversed =
                Map.of("title", "CAFE", "date", "2025-03-02", "amount", "82.05", "type", "income");
        var body = Map.of("entries", List.of(salary, purchase, purchase, different, reversed));
        call(post(preview), null, body, 401);
        var result = call(post(preview), token, body, 200);
        var suggestions = result.get("suggestions");
        assertThat(suggestions.get(0).get("ready").asBoolean()).isTrue();
        assertThat(suggestions.get(1).get("status").asString()).isEqualTo("unavailable");
        assertThat(suggestions.get(2).get("duplicate").asString()).contains("reference");
        assertThat(suggestions.get(3).get("duplicate").asString()).isEmpty();
        assertThat(suggestions.get(4).get("reversal").asString()).contains("Opposite");
        assertThat(suggestions.get(1).get("reversal").asString()).contains("Opposite");
        var selected = Map.of("transaction", purchase, "category", "Food", "remember", true);
        var id = result.get("requestId").asString();
        var batch =
                Map.of(
                        "requestId",
                        id,
                        "entries",
                        List.of(selected, Map.of("transaction", salary, "category", "Salary")));
        call(post(confirm), null, batch, 401);
        call(
                post(confirm),
                token,
                Map.of(
                        "requestId",
                        id,
                        "entries",
                        List.of(selected, Map.of("transaction", salary, "category", "Food"))),
                400);
        assertThat(mongo.getCollection("transactions").countDocuments()).isZero();
        call(post(confirm), token, batch, 200);
        call(post(confirm), token, batch, 200);
        assertThat(mongo.getCollection("transactions").countDocuments()).isEqualTo(2);
        var saved = call(get("/api/transactions"), token, null, 200).toString();
        assertThat(saved)
                .contains("-82.05", "40000")
                .doesNotContain("statementReference", "statementFingerprint");
        call(post(confirm), token, Map.of("requestId", id, "entries", List.of(selected)), 409);
        var current = call(post(preview), token, body, 200).get("suggestions").get(1);
        assertThat(current.get("status").asString()).isEqualTo("remembered");
        assertThat(current.get("duplicate").asString()).contains("Cafe on 2025-03-01");
        assertThat(
                        call(post(preview), other, body, 200)
                                .get("suggestions")
                                .get(1)
                                .get("duplicate")
                                .asString())
                .isEmpty();
        call(
                post(confirm),
                token,
                Map.of("requestId", UUID.randomUUID(), "entries", List.of(selected)),
                409);
        call(
                post(confirm),
                token,
                Map.of(
                        "requestId",
                        UUID.randomUUID(),
                        "entries",
                        List.of(
                                Map.of(
                                        "transaction",
                                        purchase,
                                        "category",
                                        "Food",
                                        "acceptDuplicate",
                                        true))),
                200);
        assertThat(mongo.getCollection("transactions").countDocuments()).isEqualTo(3);
    }

    @Test
    void statementMatchesManualPurchasesWithoutMatchingEverySimilarPrice() throws Exception {
        var token = signup("manual@statement.test");
        var entry =
                Map.of(
                        "title",
                        "Big Basket",
                        "date",
                        "2025-01-04",
                        "amount",
                        "124",
                        "type",
                        "expense");
        call(
                post("/api/expense"),
                token,
                Map.of(
                        "title",
                        "bigbasket",
                        "date",
                        "2025-01-02",
                        "amount",
                        "124.00",
                        "category",
                        "Grocery"),
                201);
        var different = new HashMap<>(entry);
        different.put("title", "Taxi");
        var rows =
                call(
                                post("/api/transactions/import/preview"),
                                token,
                                Map.of("entries", List.of(entry, different)),
                                200)
                        .get("suggestions");
        assertThat(rows.get(0).get("duplicate").asString()).contains("bigbasket on");
        assertThat(rows.get(1).get("duplicate").asString()).isEmpty();
        var invalid = new HashMap<>(entry);
        invalid.put("amount", "1.001");
        call(
                post("/api/transactions/import/preview"),
                token,
                Map.of("entries", List.of(invalid)),
                400);
        invalid.put("amount", "100");
        invalid.put("date", "2099-01-01");
        call(
                post("/api/transactions/import/confirm"),
                token,
                Map.of(
                        "requestId",
                        UUID.randomUUID(),
                        "entries",
                        List.of(Map.of("transaction", invalid, "category", "Food"))),
                400);
    }

    @Test
    void quickAddPreviewsWithoutWritingAndConfirmsReviewedRowsOncePerAccount() throws Exception {
        String preview = "/api/transactions/quick-add/preview";
        String confirm = "/api/transactions/quick-add/confirm";
        var note = Map.of("text", "Aaj 120 ka lunch kiya, 60 auto mein aur 250 ki groceries li.");
        call(post(preview), null, note, 401);
        var token = signup("one@quick.test");
        var other = signup("two@quick.test");
        call(post("/api/categories"), token, Map.of("type", "expense", "name", "Campus"), 201);
        call(
                post("/api/expense"),
                token,
                Map.of(
                        "title",
                        "Lunch",
                        "amount",
                        70,
                        "category",
                        "Campus",
                        "rememberCategory",
                        true),
                201);
        var draft = call(post(preview), token, note, 200);
        var rows = draft.get("expenses");
        assertThat(rows.size()).isEqualTo(3);
        assertThat(rows.get(0).get("category").asString()).isEqualTo("Campus");
        assertThat(rows.get(0).get("categoryStatus").asString()).isEqualTo("remembered");
        assertThat(rows.get(1).get("categoryStatus").asString()).isEqualTo("unavailable");
        assertThat(call(post(preview), other, note, 200).toString()).doesNotContain("Campus");
        assertThat(mongo.getCollection("transactions").countDocuments()).isEqualTo(1);
        var first =
                Map.of(
                        "title",
                        "Lunch",
                        "amount",
                        "120.25",
                        "date",
                        "2025-04-01",
                        "category",
                        "Campus");
        var second =
                Map.of(
                        "title",
                        "Cab",
                        "amount",
                        "60",
                        "date",
                        "2025-04-02",
                        "category",
                        "Transport");
        var id = draft.get("requestId").asString();
        var batch = Map.of("requestId", id, "expenses", List.of(first, second));
        call(post(confirm), null, batch, 401);
        call(post(confirm), other, batch, 400);
        call(
                post(confirm),
                token,
                Map.of(
                        "requestId",
                        id,
                        "expenses",
                        List.of(first, Map.of("title", "Cab", "amount", "-1"))),
                400);
        assertThat(mongo.getCollection("transactions").countDocuments()).isEqualTo(1);
        assertThat(call(post(confirm), token, batch, 200).get("count").asInt()).isEqualTo(2);
        call(post(confirm), token, batch, 200);
        // Simulate an interrupted ordered insert with just the first expense present.
        mongo.getCollection("transactions").deleteOne(new Document("title", "Cab"));
        assertThat(mongo.getCollection("transactions").countDocuments()).isEqualTo(2);
        call(post(confirm), token, batch, 200);
        call(post(confirm), token, Map.of("requestId", id, "expenses", List.of(second)), 409);
        var history = call(get("/api/transactions"), token, null, 200);
        assertThat(history.get("total").asInt()).isEqualTo(3);
        assertThat(history.toString()).doesNotContain("quickAddFingerprint", "Aaj 120");
        assertThat(mongo.findAll(Transaction.class))
                .extracting(tx -> tx.getAmount().toPlainString())
                .contains("-120.25", "-60");
        assertThat(call(get("/api/transactions"), other, null, 200).get("total").asInt()).isZero();
    }

    @Test
    void quickAddAcceptsAllNewBuiltInPurposesWithoutCreatingCustomCategories() throws Exception {
        var token = signup("purposes@quick.test");
        var draft =
                call(
                        post("/api/transactions/quick-add/preview"),
                        token,
                        Map.of(
                                "text",
                                "Salon 200, vet 500, insurance 900, plumber 450, charity 300, ATM fee 25"),
                        200);
        var labels =
                List.of(
                        "Personal Care",
                        "Pets",
                        "Insurance",
                        "Home Services",
                        "Donations",
                        "Bank Fees");
        var rows = new ArrayList<Map<String, String>>();
        for (var row : draft.get("expenses")) {
            var label = labels.get(rows.size());
            assertThat(draft.get("categories")).extracting(JsonNode::asString).contains(label);
            rows.add(
                    Map.of(
                            "title", row.get("title").asString(),
                            "date", row.get("date").asString(),
                            "amount", row.get("amount").asString(),
                            "category", label));
        }
        assertThat(rows).hasSize(labels.size());
        call(
                post("/api/transactions/quick-add/confirm"),
                token,
                Map.of("requestId", draft.get("requestId").asString(), "expenses", rows),
                200);
        assertThat(mongo.findAll(Transaction.class))
                .extracting(Transaction::getCategory)
                .containsExactlyInAnyOrderElementsOf(labels);
        assertThat(mongo.getCollection("categories").countDocuments()).isZero();
    }

    @Test
    void authenticationAndTutorialPreserveTheFrontendContract() throws Exception {
        String token = signup("TEST@example.com");
        var user = call(get("/api/auth/profile"), token, null, 200);
        assertThat(user.get("email").asString()).isEqualTo("test@example.com");
        assertThat(user.has("password")).isFalse();
        assertThat(user.get("hasSeenTutorial").asBoolean()).isFalse();
        assertThat(
                        call(post("/api/auth/complete-tutorial"), token, Map.of(), 200)
                                .get("hasSeenTutorial")
                                .asBoolean())
                .isTrue();
        assertThat(
                        call(
                                        post("/api/auth/login"),
                                        null,
                                        Map.of(
                                                "email",
                                                "test@example.com",
                                                "password",
                                                "test-password"),
                                        200)
                                .get("token")
                                .asString())
                .isNotBlank();
        call(
                post("/api/auth/signup"),
                null,
                Map.of("name", "Other", "email", "test@example.com", "password", "password"),
                409);
        call(
                post("/api/auth/login"),
                null,
                Map.of("email", "test@example.com", "password", "wrong"),
                401);
        call(
                post("/api/auth/signup"),
                null,
                Map.of("name", "", "email", "bad", "password", "short"),
                400);
    }

    @Test
    void bcryptjsPasswordsExpressJwtAndMongooseObjectIdsRemainReadable() throws Exception {
        var fixture = json.readTree(getClass().getResourceAsStream("/express-auth-fixture.json"));
        var id = new ObjectId(fixture.get("id").asString());
        mongo.getCollection("users")
                .insertOne(
                        new Document("_id", id)
                                .append("name", "Existing User")
                                .append("email", fixture.get("email").asString())
                                .append("password", fixture.get("hash").asString()));
        mongo.getCollection("transactions")
                .insertOne(
                        new Document("_id", new ObjectId())
                                .append("user", id)
                                .append("title", "Existing expense")
                                .append("type", "expense")
                                .append("category", "Food")
                                .append("amount", -12.50)
                                .append("date", Date.from(Instant.parse("2026-01-10T00:00:00Z"))));
        var profile = call(get("/api/auth/profile"), fixture.get("token").asString(), null, 200);
        assertThat(profile.get("_id").asString()).isEqualTo(id.toHexString());
        assertThat(profile.get("hasSeenTutorial").asBoolean()).isFalse();
        call(
                post("/api/auth/login"),
                null,
                Map.of(
                        "email",
                        fixture.get("email").asString(),
                        "password",
                        fixture.get("password").asString()),
                200);
        var transactions =
                call(get("/api/transactions"), fixture.get("token").asString(), null, 200);
        assertThat(transactions.get("total").asInt()).isEqualTo(1);
        assertThat(transactions.get("transactions").get(0).get("amount").decimalValue())
                .isEqualByComparingTo("-12.50");
    }

    @Test
    void documentsWithOldJavaTypeHintsRemainReadableAfterPackageMoves() throws Exception {
        String token = signup("compatibility@example.com");
        String user = userId(token);
        mongo.getCollection("users")
                .updateOne(
                        new Document("_id", new ObjectId(user)),
                        new Document(
                                "$set", new Document("_class", "com.expensetracker.domain.User")));
        mongo.getCollection("transactions")
                .insertOne(
                        new Document("_id", new ObjectId())
                                .append("_class", "com.expensetracker.domain.Transaction")
                                .append("user", new ObjectId(user))
                                .append("title", "Before restructure")
                                .append("type", "expense")
                                .append("amount", -25.0)
                                .append("category", "Food")
                                .append("date", Date.from(Instant.parse("2026-01-01T00:00:00Z"))));
        assertThat(call(get("/api/transactions"), token, null, 200).get("total").asInt())
                .isEqualTo(1);
        var created = expense(token, "After restructure", "Food", 50, "2026-01-02");
        var raw =
                mongo.getCollection("transactions")
                        .find(new Document("_id", new ObjectId(created.get("_id").asString())))
                        .first();
        assertThat(raw.getString("_class")).isEqualTo("transactions");
    }

    @Test
    void bearerSecurityRejectsTamperedExpiredAndMissingTokens() throws Exception {
        call(get("/api/transactions"), null, null, 401);
        call(get("/api/transactions"), "not-a-jwt", null, 401);
        String token = signup("owner@example.com");
        String id = userId(token);
        String expired =
                JWT.create()
                        .withClaim("id", id)
                        .withExpiresAt(Instant.now().minusSeconds(60))
                        .sign(Algorithm.HMAC256(SECRET));
        String forged =
                JWT.create().withClaim("id", id).sign(Algorithm.HMAC256("a-different-secret"));
        call(get("/api/transactions"), expired, null, 401);
        call(get("/api/transactions"), forged, null, 401);
        call(get("/actuator/env"), token, null, 403);
    }

    @Test
    void transactionsNormalizeSignsValidatePayloadsFilterAndPaginate() throws Exception {
        String token = signup("owner@example.com");
        var tx = expense(token, "Coffee [special]", "Food", 150, "2026-01-31T23:59:59.999Z");
        assertThat(tx.get("amount").asInt()).isEqualTo(-150);
        assertThat(tx.get("date").asString()).isEqualTo("2026-01-31T23:59:59.999Z");
        call(
                post("/api/income"),
                token,
                Map.of("title", "Salary", "amount", 1000, "date", "2026-01-01"),
                201);
        expense(token, "February coffee", "Food", 200, "2026-02-01");
        var filtered =
                call(
                        get("/api/transactions")
                                .param("category", "Food")
                                .param("startDate", "2026-01-01")
                                .param("endDate", "2026-01-31"),
                        token,
                        null,
                        200);
        assertThat(filtered.get("total").asInt()).isEqualTo(1);
        assertThat(
                        call(
                                        get("/api/transactions").param("search", "[special]"),
                                        token,
                                        null,
                                        200)
                                .get("total")
                                .asInt())
                .isEqualTo(1);
        assertThat(
                        call(
                                        get("/api/transactions")
                                                .param("limit", "1")
                                                .param("page", "2"),
                                        token,
                                        null,
                                        200)
                                .get("totalPages")
                                .asInt())
                .isEqualTo(3);
        call(get("/api/transactions").param("page", "0"), token, null, 400);
        call(get("/api/transactions").param("startDate", "broken"), token, null, 400);
        call(post("/api/expense"), token, Map.of("title", "Invalid", "amount", -1), 400);
        call(post("/api/expense"), token, Map.of("title", "Invalid", "amount", "NaN"), 400);
        call(delete("/api/transactions/" + tx.get("_id").asString()), token, null, 200);
        assertThat(call(get("/api/transactions"), token, null, 200).get("total").asInt())
                .isEqualTo(2);
    }

    @Test
    void editsPersistInListsAndDashboardWithoutCreatingTransactions() throws Exception {
        String token = signup("editor@example.com");
        String date = YearMonth.now(ZoneOffset.UTC).atDay(1).toString();
        var original = expense(token, "Coffee", "Food", 100, "2025-01-01");
        String id = original.get("_id").asString();
        var updated =
                call(
                        put("/api/transactions/" + id),
                        token,
                        Map.of(
                                "title",
                                "  Train pass  ",
                                "amount",
                                "250.75",
                                "category",
                                "Transport",
                                "date",
                                date),
                        200);
        assertThat(updated.get("_id").asString()).isEqualTo(id);
        assertThat(updated.get("title").asString()).isEqualTo("Train pass");
        assertThat(updated.get("amount").decimalValue()).isEqualByComparingTo("-250.75");
        assertThat(updated.get("category").asString()).isEqualTo("Transport");
        assertThat(updated.get("date").asString()).isEqualTo(date + "T00:00:00Z");
        assertThat(updated.get("type").asString()).isEqualTo("expense");
        var listed = call(get("/api/transactions").param("search", "Train pass"), token, null, 200);
        assertThat(listed.get("total").asInt()).isEqualTo(1);
        assertThat(listed.get("transactions").get(0).get("amount").decimalValue())
                .isEqualByComparingTo("-250.75");
        var dashboard = call(get("/api/dashboard"), token, null, 200);
        assertThat(dashboard.get("allTransactions").size()).isEqualTo(1);
        assertThat(dashboard.get("allTransactions").get(0).get("amount").decimalValue())
                .isEqualByComparingTo("-250.75");
        var report =
                call(
                        get("/api/reports/monthly")
                                .param(
                                        "month",
                                        String.valueOf(
                                                YearMonth.now(ZoneOffset.UTC).getMonthValue()))
                                .param(
                                        "year",
                                        String.valueOf(YearMonth.now(ZoneOffset.UTC).getYear())),
                        token,
                        null,
                        200);
        assertThat(report.get("expense").decimalValue()).isEqualByComparingTo("250.75");
        var income =
                call(
                        post("/api/income"),
                        token,
                        Map.of("title", "Salary", "amount", 1000, "date", date),
                        201);
        var editedIncome =
                call(
                        put("/api/transactions/" + income.get("_id").asString()),
                        token,
                        Map.of(
                                "title",
                                "Salary corrected",
                                "amount",
                                2000,
                                "category",
                                "Salary",
                                "date",
                                date),
                        200);
        assertThat(editedIncome.get("amount").asInt()).isEqualTo(2000);
        assertThat(editedIncome.get("type").asString()).isEqualTo("income");
        assertThat(call(get("/api/transactions"), token, null, 200).get("total").asInt())
                .isEqualTo(2);
    }

    @Test
    void editsRequireOwnershipAndValidDataAndPreserveSplits() throws Exception {
        String alice = signup("alice@example.com"), bob = signup("bob@example.com");
        String id = expense(alice, "Dinner", "Food", 100, "2026-01-01").get("_id").asString();
        var payload =
                Map.of(
                        "title",
                        "Updated dinner",
                        "amount",
                        120,
                        "category",
                        "Food",
                        "date",
                        "2026-01-02");
        call(put("/api/transactions/" + id), null, payload, 401);
        call(put("/api/transactions/" + id), bob, payload, 404);
        call(put("/api/transactions/" + new ObjectId()), alice, payload, 404);
        call(put("/api/transactions/bad-id"), alice, payload, 400);
        for (var invalid :
                List.of(
                        Map.of("title", "", "amount", 120),
                        Map.of("title", "Invalid", "amount", 0),
                        Map.of("title", "Invalid", "amount", -1),
                        Map.of("title", "Invalid", "amount", "1.001"),
                        Map.of("title", "Invalid", "amount", 120, "date", "broken"),
                        Map.of("title", "Invalid", "amount", 120, "type", "income"))) {
            call(put("/api/transactions/" + id), alice, invalid, 400);
        }
        assertThat(
                        call(get("/api/transactions"), alice, null, 200)
                                .get("transactions")
                                .get(0)
                                .get("title")
                                .asString())
                .isEqualTo("Dinner");
        call(
                post("/api/splits/split/" + id),
                alice,
                Map.of("splits", List.of(Map.of("name", "Bob", "amount", 40))),
                200);
        call(post("/api/splits/settle/" + id + "/Bob"), alice, Map.of(), 200);
        call(put("/api/transactions/" + id), alice, Map.of("title", "Dinner", "amount", 30), 400);
        var updated = call(put("/api/transactions/" + id), alice, payload, 200);
        assertThat(updated.get("splitDetails").get(0).get("amount").asInt()).isEqualTo(40);
        assertThat(updated.get("splitDetails").get(0).get("status").asString())
                .isEqualTo("settled");
    }

    @Test
    void editingCanAutoDetectCategoryAndPreservesDateWhenOmitted() throws Exception {
        String token = signup("editor@example.com");
        String id =
                expense(token, "Old title", "Food", 100, "2026-01-01T18:30:00Z")
                        .get("_id")
                        .asString();
        var updated =
                call(
                        put("/api/transactions/" + id),
                        token,
                        Map.of("title", "New title", "amount", 150, "category", ""),
                        200);
        assertThat(updated.get("category").asString()).isEqualTo("General");
        assertThat(updated.get("date").asString()).isEqualTo("2026-01-01T18:30:00Z");
    }

    @Test
    void importSupportsBothPathsAndValidatesWholeBatchBeforeWriting() throws Exception {
        String token = signup("owner@example.com");
        var payload =
                Map.of(
                        "transactions",
                        List.of(
                                Map.of(
                                        "title",
                                        "Imported",
                                        "amount",
                                        50,
                                        "type",
                                        "expense",
                                        "date",
                                        "2026-01-01")));
        call(post("/api/transactions/batch"), token, payload, 201);
        call(post("/api/batch"), token, payload, 201);
        assertThat(call(get("/api/transactions"), token, null, 200).get("total").asInt())
                .isEqualTo(2);
        call(
                post("/api/transactions/batch"),
                token,
                Map.of(
                        "transactions",
                        List.of(
                                Map.of("title", "Valid", "amount", 50, "type", "expense"),
                                Map.of(
                                        "title", "Invalid", "amount", 50, "type", "expense", "date",
                                        "invalid"))),
                400);
        assertThat(call(get("/api/transactions"), token, null, 200).get("total").asInt())
                .isEqualTo(2);
    }

    @Test
    void ownerIsolationAppliesToTransactionsGoalsRecurringAndCategories() throws Exception {
        String alice = signup("alice@example.com"), bob = signup("bob@example.com");
        String id = expense(alice, "Private", "Food", 100, "2026-01-01").get("_id").asString();
        call(delete("/api/transactions/" + id), bob, null, 404);
        assertThat(call(get("/api/dashboard"), bob, null, 200).get("allTransactions").size())
                .isZero();
        String goal =
                call(post("/api/goals"), alice, Map.of("name", "Trip", "targetAmount", 500), 201)
                        .get("_id")
                        .asString();
        call(put("/api/goals/" + goal), bob, Map.of("currentAmount", 500), 404);
        call(
                put("/api/goals/" + goal),
                alice,
                Map.of("user", userId(bob), "currentAmount", 100),
                200);
        assertThat(call(get("/api/goals"), bob, null, 200).size()).isZero();
        assertThat(call(get("/api/goals"), alice, null, 200).size()).isEqualTo(1);
        String recurringId = createRecurring(alice, "2026-01-01");
        call(put("/api/recurring/" + recurringId), bob, Map.of("status", "paused"), 404);
        call(
                post("/api/categories"),
                alice,
                Map.of("name", "Private category", "type", "expense"),
                201);
        assertThat(
                        call(get("/api/categories").param("type", "expense"), bob, null, 200)
                                .get("categories")
                                .size())
                .isZero();
    }

    @Test
    void categoryNormalizationReusesBuiltInsAndCustomNames() throws Exception {
        String token = signup("owner@example.com");
        assertThat(
                        call(
                                        post("/api/categories"),
                                        token,
                                        Map.of("name", " fOoD ", "type", "expense"),
                                        201)
                                .get("name")
                                .asString())
                .isEqualTo("Food");
        call(
                post("/api/categories"),
                token,
                Map.of("name", "  Pet   care  ", "type", "expense"),
                201);
        call(post("/api/categories"), token, Map.of("name", "PET CARE", "type", "expense"), 201);
        var saved =
                call(get("/api/categories").param("type", "expense"), token, null, 200)
                        .get("categories");
        assertThat(saved.size()).isEqualTo(1);
        assertThat(saved.get(0).asString()).isEqualTo("Pet care");
        call(post("/api/categories"), token, Map.of("name", "a\u200bb", "type", "expense"), 400);
        call(get("/api/categories").param("type", "bad"), token, null, 400);
    }

    @Test
    void monthlyReportsKeepBoundariesPreviousMonthAndExactAmounts() throws Exception {
        String token = signup("owner@example.com");
        expense(token, "Previous", "Food", 40, "2025-12-31T23:59:59.999Z");
        expense(token, "First", "Food", 60, "2026-01-01T00:00:00Z");
        expense(token, "Last", "Food", 70, "2026-01-31T23:59:59.999Z");
        expense(token, "Next", "Food", 80, "2026-02-01T00:00:00Z");
        var report =
                call(
                        get("/api/reports/monthly").param("month", "1").param("year", "2026"),
                        token,
                        null,
                        200);
        assertThat(report.get("expense").asInt()).isEqualTo(130);
        assertThat(report.get("previousMonth").get("expense").asInt()).isEqualTo(40);
        assertThat(report.get("transactions").size()).isEqualTo(2);
        assertThat(report.get("breakdown").get(0).get("amount").asInt()).isEqualTo(130);
        call(
                get("/api/reports/monthly").param("month", "13").param("year", "2026"),
                token,
                null,
                400);
    }

    @Test
    void budgetUsesCurrentMonthAndUpsertsOneDocument() throws Exception {
        String token = signup("owner@example.com");
        var month = YearMonth.now(ZoneOffset.UTC);
        expense(token, "Current", "Food", 100, month.atDay(1).toString());
        expense(token, "Next", "Food", 200, month.plusMonths(1).atDay(1).toString());
        call(
                post("/api/budget"),
                token,
                Map.of("monthlyLimit", 500, "categoryLimits", Map.of("Food", 200)),
                200);
        var rawBudget = mongo.getCollection("budgets").find().first();
        assertThat(rawBudget.get("monthlyLimit")).isInstanceOf(org.bson.types.Decimal128.class);
        assertThat(rawBudget.get("categoryLimits", Document.class).get("Food"))
                .isInstanceOf(org.bson.types.Decimal128.class);
        call(post("/api/budget"), token, Map.of("monthlyLimit", 600), 200);
        var usage = call(get("/api/budget"), token, null, 200);
        assertThat(usage.get("used").asInt()).isEqualTo(100);
        assertThat(usage.get("remaining").asInt()).isEqualTo(500);
        assertThat(mongo.getCollection("budgets").countDocuments()).isEqualTo(1);
    }

    @Test
    void goalsRecalculateCompletionAndRejectNegativeContributions() throws Exception {
        String token = signup("owner@example.com");
        String id =
                call(
                                post("/api/goals"),
                                token,
                                Map.of("name", "Save", "targetAmount", "100.00", "deadline", ""),
                                201)
                        .get("_id")
                        .asString();
        assertThat(
                        call(put("/api/goals/" + id), token, Map.of("currentAmount", 100), 200)
                                .get("status")
                                .asString())
                .isEqualTo("completed");
        assertThat(
                        call(put("/api/goals/" + id), token, Map.of("targetAmount", 200), 200)
                                .get("status")
                                .asString())
                .isEqualTo("active");
        call(put("/api/goals/" + id), token, Map.of("currentAmount", -1), 400);
        call(delete("/api/goals/" + id), token, null, 200);
    }

    String createRecurring(String token, String startDate) throws Exception {
        return call(
                        post("/api/recurring"),
                        token,
                        Map.of(
                                "title",
                                "Rent",
                                "amount",
                                "100.00",
                                "category",
                                "Rent",
                                "type",
                                "expense",
                                "frequency",
                                "monthly",
                                "startDate",
                                startDate),
                        201)
                .get("_id")
                .asString();
    }

    @Test
    void recurringRetriesAndConcurrentProcessingDoNotDuplicateExpenses() throws Exception {
        String token = signup("owner@example.com");
        String owner = userId(token);
        Instant occurrence = Instant.now().minusSeconds(60);
        String id = createRecurring(token, occurrence.toString());
        try (var executor = Executors.newFixedThreadPool(4)) {
            var calls = new ArrayList<Callable<List<Transaction>>>();
            for (int i = 0; i < 4; i++) calls.add(() -> recurring.process(owner));
            for (var future : executor.invokeAll(calls)) future.get();
        }
        var all = call(get("/api/transactions"), token, null, 200);
        assertThat(all.get("total").asInt()).isEqualTo(1);
        assertThat(all.get("transactions").get(0).get("amount").asInt()).isEqualTo(-100);
        // Simulate a restart after the expense insert succeeded but advancing the schedule failed.
        mongo.getCollection("recurringtransactions")
                .updateOne(
                        new Document("_id", new ObjectId(id)),
                        new Document(
                                "$set", new Document("nextOccurrence", Date.from(occurrence))));
        call(post("/api/recurring/process"), token, Map.of(), 200);
        assertThat(call(get("/api/transactions"), token, null, 200).get("total").asInt())
                .isEqualTo(1);
        call(put("/api/recurring/" + id), token, Map.of("status", "paused"), 200);
        call(delete("/api/recurring/" + id), token, null, 200);
    }

    @Test
    void splitOwnershipAmountsSocialResponsesAndSettlementsWork() throws Exception {
        String alice = signup("alice@example.com"),
                bob = signup("bob@example.com"),
                eve = signup("eve@example.com");
        String tx = expense(alice, "Dinner", "Food", 100, "2026-01-01").get("_id").asString();
        call(
                post("/api/splits/split/" + tx),
                alice,
                Map.of("splits", List.of(Map.of("name", "Bob", "amount", 40))),
                200);
        assertThat(call(get("/api/splits/summary"), alice, null, 200).get("debts").size())
                .isEqualTo(1);
        call(
                post("/api/splits/split/" + tx),
                alice,
                Map.of("splits", List.of(Map.of("name", "Bob", "amount", 140))),
                400);
        call(post("/api/splits/settle/" + tx + "/Bob"), bob, Map.of(), 404);
        call(post("/api/splits/settle/" + tx + "/Bob"), alice, Map.of(), 200);
        String split =
                call(
                                post("/api/splits/send-request"),
                                alice,
                                Map.of(
                                        "toEmail",
                                        "BOB@example.com",
                                        "amount",
                                        40,
                                        "transactionTitle",
                                        "Dinner"),
                                201)
                        .get("_id")
                        .asString();
        assertThat(call(get("/api/splits/summary"), bob, null, 200).get("ious").size())
                .isEqualTo(1);
        call(patch("/api/splits/respond-request/" + split), eve, Map.of("status", "accepted"), 404);
        call(patch("/api/splits/respond-request/" + split), bob, Map.of("status", "accepted"), 200);
        call(patch("/api/splits/settle-social/" + split), eve, Map.of(), 404);
        call(patch("/api/splits/settle-social/" + split), bob, Map.of(), 200);
        assertThat(call(get("/api/splits/summary"), bob, null, 200).get("ious").size()).isZero();
    }

    @Test
    void streaksAndBadgesAreIdempotentAndNeverExposePasswords() throws Exception {
        String token = signup("owner@example.com");
        for (int i = 0; i < 2; i++)
            assertThat(
                            call(post("/api/gamification/check-streak"), token, Map.of(), 200)
                                    .get("streakCount")
                                    .asInt())
                    .isEqualTo(1);
        expense(token, "First", "Food", 1, "2026-01-01");
        assertThat(
                        call(post("/api/gamification/sync-badges"), token, Map.of(), 200)
                                .get("unlocked")
                                .size())
                .isEqualTo(1);
        assertThat(
                        call(post("/api/gamification/sync-badges"), token, Map.of(), 200)
                                .get("unlocked")
                                .size())
                .isZero();
        var status = call(get("/api/gamification/status"), token, null, 200);
        assertThat(status.get("badges").size()).isEqualTo(1);
        assertThat(status.has("password")).isFalse();
    }

    @Test
    void predictionOutageFallsBackWithoutLosingExpense() throws Exception {
        String token = signup("owner@example.com");
        var tx =
                call(
                        post("/api/expense"),
                        token,
                        Map.of("title", "Unclassified", "amount", 12),
                        201);
        assertThat(tx.get("category").asString()).isEqualTo("General");
        assertThat(tx.get("aiConfidence").asDouble()).isZero();
        assertThat(tx.get("categoryStatus").asString()).isEqualTo("unavailable");
        assertThat(call(get("/api/insights"), token, null, 200).get("insights").size())
                .isPositive();
    }

    @Test
    void personalRulesAreExplicitPrivateAndAppliedDuringModelOutages() throws Exception {
        String alice = signup("alice-memory@example.com"), bob = signup("bob-memory@example.com");
        var first =
                call(
                        post("/api/expense"),
                        alice,
                        Map.of(
                                "title",
                                "Uber travel",
                                "amount",
                                180,
                                "category",
                                "Transport",
                                "rememberCategory",
                                true),
                        201);
        assertThat(first.get("categoryRuleSaved").asBoolean()).isTrue();
        assertThat(first.get("categoryStatus").asString()).isEqualTo("manual");
        var ruleIndexes =
                mongo.getCollection("categoryrules").listIndexes().into(new ArrayList<>());
        assertThat(ruleIndexes)
                .anyMatch(
                        index ->
                                "user_description".equals(index.getString("name"))
                                        && Boolean.TRUE.equals(index.getBoolean("unique")));

        var matched =
                call(
                        post("/api/expense"),
                        alice,
                        Map.of("title", "  Ｕｂｅｒ   TRAVEL  ", "amount", 200),
                        201);
        assertThat(matched.get("category").asString()).isEqualTo("Transport");
        assertThat(matched.get("categoryStatus").asString()).isEqualTo("remembered");
        assertThat(matched.get("aiConfidence").asDouble()).isZero();
        var otherUser =
                call(post("/api/expense"), bob, Map.of("title", "Uber travel", "amount", 200), 201);
        assertThat(otherUser.get("categoryStatus").asString()).isEqualTo("unavailable");
        var different =
                call(post("/api/expense"), alice, Map.of("title", "Uber Eats", "amount", 300), 201);
        assertThat(different.get("categoryStatus").asString()).isEqualTo("unavailable");
        var manual = expense(alice, "Uber travel", "Travel", 100, "2026-10-21");
        assertThat(manual.get("category").asString()).isEqualTo("Travel");
        var rules = call(get("/api/category-rules"), alice, null, 200);
        assertThat(rules.size()).isEqualTo(1);
        assertThat(call(get("/api/category-rules"), bob, null, 200).size()).isZero();
        String id = rules.get(0).get("_id").asString();
        call(
                put("/api/category-rules/" + id),
                bob,
                Map.of("description", "Uber travel", "category", "Food", "enabled", true),
                404);
        call(delete("/api/category-rules/" + id), bob, null, 404);
        call(get("/api/category-rules"), null, null, 401);
        call(
                put("/api/category-rules/" + id),
                null,
                Map.of("description", "Uber travel", "category", "Food", "enabled", true),
                401);
        call(delete("/api/category-rules/" + id), null, null, 401);
    }

    @Test
    void correctionHistoryAndCustomCategoryMemoryPersistWithoutRewritingOtherExpenses()
            throws Exception {
        String token = signup("correction@example.com");
        call(
                post("/api/categories"),
                token,
                Map.of("name", "Office commute", "type", "expense"),
                201);
        var original =
                call(
                        post("/api/expense"),
                        token,
                        Map.of("title", "Uber travel", "amount", 180),
                        201);
        String id = original.get("_id").asString();
        var corrected =
                call(
                        put("/api/transactions/" + id),
                        token,
                        Map.of(
                                "title",
                                "Uber travel",
                                "amount",
                                180,
                                "category",
                                "Office commute",
                                "rememberCategory",
                                true),
                        200);
        assertThat(corrected.get("categoryHistory").size()).isEqualTo(1);
        assertThat(corrected.get("categoryHistory").get(0).get("previousCategory").asString())
                .isEqualTo("General");
        assertThat(corrected.get("categoryHistory").get(0).get("previousStatus").asString())
                .isEqualTo("unavailable");
        assertThat(corrected.get("categoryHistory").get(0).get("category").asString())
                .isEqualTo("Office commute");
        var subsequent =
                call(
                        post("/api/expense"),
                        token,
                        Map.of("title", "Uber travel", "amount", 220),
                        201);
        assertThat(subsequent.get("category").asString()).isEqualTo("Office commute");
        var edited =
                call(
                        put("/api/transactions/" + id),
                        token,
                        Map.of("title", "Uber travel", "amount", 185, "category", "Office commute"),
                        200);
        assertThat(edited.get("categoryHistory").size()).isEqualTo(1);
        var rule = call(get("/api/category-rules"), token, null, 200).get(0);
        String ruleId = rule.get("_id").asString();
        call(
                put("/api/category-rules/" + ruleId),
                token,
                Map.of("description", "Uber travel", "category", "Travel", "enabled", false),
                200);
        assertThat(
                        call(
                                        post("/api/expense"),
                                        token,
                                        Map.of("title", "Uber travel", "amount", 50),
                                        201)
                                .get("categoryStatus")
                                .asString())
                .isEqualTo("unavailable");
        call(
                put("/api/category-rules/" + ruleId),
                token,
                Map.of("description", "Uber travel", "category", "Travel", "enabled", true),
                200);
        assertThat(
                        call(
                                        post("/api/expense"),
                                        token,
                                        Map.of("title", "Uber travel", "amount", 50),
                                        201)
                                .get("category")
                                .asString())
                .isEqualTo("Travel");
        call(delete("/api/category-rules/" + ruleId), token, null, 204);
        assertThat(call(get("/api/category-rules"), token, null, 200).size()).isZero();
        assertThat(mongo.findById(id, Transaction.class).getCategory()).isEqualTo("Office commute");
        assertThat(mongo.findById(id, Transaction.class).getCategoryHistory()).hasSize(1);
        assertThat(
                        mongo.getCollection("transactions")
                                .find(new Document("_id", new ObjectId(id)))
                                .first())
                .doesNotContainKey("categoryRuleSaved");
    }

    @Test
    void importsUseMemoryButNeverTeachItAndManualOverridesAreOneOff() throws Exception {
        String token = signup("import-memory@example.com");
        call(
                post("/api/expense"),
                token,
                Map.of(
                        "title",
                        "Uber ride",
                        "amount",
                        100,
                        "category",
                        "Transport",
                        "rememberCategory",
                        true),
                201);
        call(
                post("/api/batch"),
                token,
                Map.of(
                        "transactions",
                        List.of(
                                Map.of("title", "UBER  RIDE", "amount", 180, "type", "expense"),
                                Map.of(
                                        "title",
                                        "Uber ride",
                                        "amount",
                                        80,
                                        "type",
                                        "expense",
                                        "category",
                                        "Travel"),
                                Map.of("title", "Uber ride", "amount", 50, "type", "income"))),
                201);
        var docs = mongo.findAll(Transaction.class);
        assertThat(docs).filteredOn(tx -> "remembered".equals(tx.getCategoryStatus())).hasSize(1);
        assertThat(docs).filteredOn(tx -> "Travel".equals(tx.getCategory())).hasSize(1);
        assertThat(docs)
                .filteredOn(tx -> "income".equals(tx.getType()))
                .allMatch(tx -> "Income".equals(tx.getCategory()));
        assertThat(
                        call(get("/api/category-rules"), token, null, 200)
                                .get(0)
                                .get("category")
                                .asString())
                .isEqualTo("Transport");
        call(
                post("/api/expense"),
                token,
                Map.of("title", "Coffee", "amount", 60, "category", "Food"),
                201);
        assertThat(call(get("/api/category-rules"), token, null, 200).size()).isEqualTo(1);
        assertThat(
                        call(
                                        post("/api/expense"),
                                        token,
                                        Map.of("title", "Coffee", "amount", 60),
                                        201)
                                .get("categoryStatus")
                                .asString())
                .isEqualTo("unavailable");
    }

    @Test
    void invalidMemoryChoicesFailBeforeSavingAndDuplicateDescriptionsHaveOneRule()
            throws Exception {
        String token = signup("validation-memory@example.com");
        call(
                post("/api/expense"),
                token,
                Map.of("title", "Uber", "amount", 180, "rememberCategory", true),
                400);
        call(
                post("/api/expense"),
                token,
                Map.of(
                        "title",
                        "Uber",
                        "amount",
                        180,
                        "category",
                        "Unsaved category",
                        "rememberCategory",
                        true),
                400);
        call(
                post("/api/income"),
                token,
                Map.of(
                        "title",
                        "Salary",
                        "amount",
                        180,
                        "category",
                        "Salary",
                        "rememberCategory",
                        true),
                400);
        call(
                post("/api/batch"),
                token,
                Map.of(
                        "transactions",
                        List.of(
                                Map.of(
                                        "title",
                                        "Uber",
                                        "amount",
                                        100,
                                        "category",
                                        "Transport",
                                        "type",
                                        "expense",
                                        "rememberCategory",
                                        true))),
                400);
        assertThat(mongo.findAll(Transaction.class)).isEmpty();
        call(
                post("/api/expense"),
                token,
                Map.of(
                        "title",
                        "Uber",
                        "amount",
                        180,
                        "category",
                        "Transport",
                        "rememberCategory",
                        true),
                201);
        call(
                post("/api/expense"),
                token,
                Map.of(
                        "title",
                        "UBER",
                        "amount",
                        180,
                        "category",
                        "Travel",
                        "rememberCategory",
                        true),
                201);
        var rules = call(get("/api/category-rules"), token, null, 200);
        assertThat(rules.size()).isEqualTo(1);
        assertThat(rules.get(0).get("category").asString()).isEqualTo("Travel");
        call(
                post("/api/expense"),
                token,
                Map.of(
                        "title",
                        "Coffee",
                        "amount",
                        60,
                        "category",
                        "Food",
                        "rememberCategory",
                        true),
                201);
        call(
                put("/api/category-rules/" + rules.get(0).get("_id").asString()),
                token,
                Map.of("description", "Coffee", "category", "Transport", "enabled", true),
                400);
        assertThat(call(get("/api/category-rules"), token, null, 200).size()).isEqualTo(2);
    }

    @Test
    void malformedRequestsUseActionableClientErrors() throws Exception {
        String token = signup("owner@example.com");
        call(get("/api/reports/monthly"), token, null, 400);
        call(get("/api/categories"), token, null, 400);
        call(get("/api/does-not-exist"), token, null, 404);
        call(delete("/api/auth/profile"), token, null, 405);
    }

    @Test
    void embeddedServerServesRealHttpRequests() throws Exception {
        var request =
                java.net.http.HttpRequest.newBuilder(
                                java.net.URI.create("http://127.0.0.1:" + port + "/api/health"))
                        .GET()
                        .build();
        var response =
                java.net.http.HttpClient.newHttpClient()
                        .send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(json.readTree(response.body()).get("status").asString()).isEqualTo("ok");
    }

    @Test
    void startupReusesExistingMongooseIndexes() {
        var emailIndexes =
                mongo.getCollection("users").listIndexes().into(new ArrayList<>()).stream()
                        .filter(index -> new Document("email", 1).equals(index.get("key")))
                        .toList();
        assertThat(emailIndexes).hasSize(1);
        assertThat(emailIndexes.getFirst().getString("name")).isEqualTo("email_1");
        assertThat(emailIndexes.getFirst().getBoolean("unique")).isTrue();
        var splitIndexes =
                mongo.getCollection("splitrequests").listIndexes().into(new ArrayList<>()).stream()
                        .filter(index -> new Document("toEmail", 1).equals(index.get("key")))
                        .toList();
        assertThat(splitIndexes).hasSize(1);
        assertThat(splitIndexes.getFirst().getString("name")).isEqualTo("toEmail_1");
    }

    @Test
    void healthAndCorsAllowOnlyConfiguredOrigins() throws Exception {
        call(get("/api/health"), null, null, 200);
        mvc.perform(
                        options("/api/transactions")
                                .header("Origin", "https://app.example.com")
                                .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(
                        header().string("Access-Control-Allow-Origin", "https://app.example.com"));
        mvc.perform(
                        options("/api/transactions")
                                .header("Origin", "http://localhost:5173")
                                .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isForbidden());
        mvc.perform(
                        options("/api/transactions")
                                .header("Origin", "http://localhost:5173.evil.example")
                                .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isForbidden());
    }

    @Test
    void planningIsAuthenticatedPeriodAwareAndHonestAboutMissingIncome() throws Exception {
        call(get("/api/analytics"), null, null, 401);
        String owner = signup("planning-owner@example.com");
        String other = signup("planning-other@example.com");
        var today = LocalDate.now(ZoneOffset.UTC);
        var month = YearMonth.from(today);
        expense(owner, "Lunch", "Food", 100, today.toString());
        expense(owner, "Prior year", "Food", 900, month.minusYears(1).atDay(1).toString());
        expense(other, "Private purchase", "Food", 700, today.toString());
        var response =
                call(get("/api/analytics").param("month", month.toString()), owner, null, 200);
        assertThat(response.get("summary").get("spending").asDouble()).isEqualTo(100);
        assertThat(response.get("summary").get("savingsRate").isNull()).isTrue();
        assertThat(response.get("summary").get("changePercent").isNull()).isTrue();
        assertThat(response.get("outlook").get("status").asString()).isEqualTo("needs_history");
        assertThat(response.get("categories").get(0).get("count").asInt()).isEqualTo(1);
        assertThat(
                        call(get("/api/analytics"), other, null, 200)
                                .get("summary")
                                .get("spending")
                                .asDouble())
                .isEqualTo(700);
        call(get("/api/analytics").param("month", "2026-99"), owner, null, 400);
        call(
                get("/api/analytics").param("month", month.plusMonths(1).toString()),
                owner,
                null,
                400);
    }

    @Test
    void scenariosAreExactReadOnlyAndValidatedAgainstTheOwnersPeriod() throws Exception {
        String token = signup("scenario@example.com");
        var date = LocalDate.now(ZoneOffset.UTC);
        expense(token, "Outside food", "Outside food", 2145, date.toString());
        var body =
                Map.of(
                        "month",
                        YearMonth.from(date).toString(),
                        "category",
                        "Outside food",
                        "reductionPercent",
                        20);
        var response = call(post("/api/analytics/scenarios"), token, body, 200);
        assertThat(response.get("potentialReduction").asDouble()).isEqualTo(429);
        assertThat(response.get("adjustedSpending").asDouble()).isEqualTo(1716);
        var goal =
                call(post("/api/goals"), token, Map.of("name", "Laptop", "targetAmount", 300), 201);
        var withGoal = new java.util.HashMap<String, Object>(body);
        withGoal.put("goalId", goal.get("_id").asString());
        var goalScenario = call(post("/api/analytics/scenarios"), token, withGoal, 200);
        assertThat(goalScenario.get("goalImpact").get("possibleContribution").asDouble())
                .isEqualTo(300);
        assertThat(goalScenario.get("goalImpact").get("remainingAfter").asDouble()).isZero();
        assertThat(call(get("/api/goals"), token, null, 200).get(0).get("currentAmount").asDouble())
                .isZero();
        String other = signup("other-scenario@example.com");
        var otherGoal =
                call(
                        post("/api/goals"),
                        other,
                        Map.of("name", "Private", "targetAmount", 1000),
                        201);
        withGoal.put("goalId", otherGoal.get("_id").asString());
        call(post("/api/analytics/scenarios"), token, withGoal, 404);

        assertThat(
                        call(get("/api/analytics"), token, null, 200)
                                .get("summary")
                                .get("spending")
                                .asDouble())
                .isEqualTo(2145);
        call(
                post("/api/analytics/scenarios"),
                token,
                Map.of(
                        "month",
                        YearMonth.from(date).toString(),
                        "category",
                        "Food",
                        "reductionPercent",
                        20),
                400);
        call(
                post("/api/analytics/scenarios"),
                token,
                Map.of(
                        "month",
                        YearMonth.from(date).toString(),
                        "category",
                        "Outside food",
                        "reductionPercent",
                        101),
                400);
    }

    @Test
    void coverageConfirmationAndFeedbackStayWithTheirAccount() throws Exception {
        String owner = signup("coverage@example.com");
        String other = signup("coverage-other@example.com");
        var today = LocalDate.now(ZoneOffset.UTC);
        var month = YearMonth.from(today).toString();
        call(
                put("/api/analytics/coverage"),
                owner,
                Map.of("from", today.minusDays(60).toString(), "through", today.toString()),
                204);
        assertThat(
                        call(get("/api/analytics"), owner, null, 200)
                                .get("coverage")
                                .get("periodComplete")
                                .asBoolean())
                .isTrue();
        assertThat(
                        call(get("/api/analytics"), other, null, 200)
                                .get("coverage")
                                .get("from")
                                .isNull())
                .isTrue();
        call(
                put("/api/analytics/coverage"),
                owner,
                Map.of("from", today.toString(), "through", today.plusDays(1).toString()),
                400);
        var id =
                call(get("/api/analytics"), owner, null, 200)
                        .get("insights")
                        .get(0)
                        .get("id")
                        .asString();
        call(
                post("/api/analytics/insights/" + id + "/feedback"),
                owner,
                Map.of("month", month, "response", "dismissed"),
                204);
        assertThat(call(get("/api/analytics"), owner, null, 200).get("insights").size()).isZero();
        assertThat(call(get("/api/analytics"), other, null, 200).get("insights").size())
                .isPositive();
        call(
                post("/api/analytics/insights/not-real/feedback"),
                other,
                Map.of("month", month, "response", "dismissed"),
                404);
        call(delete("/api/analytics/coverage"), owner, null, 204);
        assertThat(
                        call(get("/api/analytics"), owner, null, 200)
                                .get("coverage")
                                .get("from")
                                .isNull())
                .isTrue();
    }

    @Test
    void confirmingARecurringCandidateIsOwnedIdempotentAndDoesNotCreateAnExpense()
            throws Exception {
        String owner = signup("pattern@example.com");
        String other = signup("pattern-other@example.com");
        var today = LocalDate.now(ZoneOffset.UTC);
        for (int weeks = 0; weeks < 3; weeks++)
            expense(owner, "Internet", "Utilities", 799, today.minusDays(1 + weeks * 7).toString());
        var response = call(get("/api/analytics"), owner, null, 200);
        String id = response.get("recurringCandidates").get(0).get("id").asString();
        var body = Map.of("month", YearMonth.from(today).toString());
        call(post("/api/analytics/recurring-candidates/" + id + "/confirm"), other, body, 404);
        var first =
                call(
                        post("/api/analytics/recurring-candidates/" + id + "/confirm"),
                        owner,
                        body,
                        200);
        var second =
                call(
                        post("/api/analytics/recurring-candidates/" + id + "/confirm"),
                        owner,
                        body,
                        200);
        assertThat(first.get("_id").asString()).isEqualTo(second.get("_id").asString());
        assertThat(call(get("/api/recurring"), owner, null, 200).size()).isEqualTo(1);
        assertThat(
                        call(get("/api/analytics"), owner, null, 200)
                                .get("categories")
                                .get(0)
                                .get("count")
                                .asInt())
                .isLessThanOrEqualTo(3);
        assertThat(
                        mongo.count(
                                new Query(Criteria.where("user").is(new ObjectId(userId(owner)))),
                                "transactions"))
                .isEqualTo(3);
    }

    @Test
    void spendingRatingsPersistWithoutChangingMoneyAndAreAccountScoped() throws Exception {
        String owner = signup("values-owner@example.com"),
                other = signup("values-other@example.com");
        var tx =
                expense(owner, "Milk", "Home foods", 120, LocalDate.now(ZoneOffset.UTC).toString());
        String id = tx.get("_id").asString();
        call(get("/api/spending-review"), null, null, 401);
        call(
                put("/api/spending-review/transactions/" + id),
                other,
                Map.of("value", "improve"),
                404);
        var saved =
                call(
                        put("/api/spending-review/transactions/" + id),
                        owner,
                        Map.of("value", "good"),
                        200);
        assertThat(saved.get("spendingValue").asString()).isEqualTo("good");
        assertThat(saved.get("amount").asDouble()).isEqualTo(-120);
        assertThat(call(get("/api/spending-review"), owner, null, 200).get("reviewedCount").asInt())
                .isEqualTo(1);
        assertThat(call(get("/api/spending-review"), other, null, 200).get("expenseCount").asInt())
                .isZero();
        call(put("/api/spending-review/transactions/" + id), owner, Map.of("value", "bad"), 400);
        call(
                put("/api/spending-review/transactions/" + id),
                owner,
                Map.of("value", "unreviewed"),
                200);
        assertThat(call(get("/api/spending-review"), owner, null, 200).get("reviewedCount").asInt())
                .isZero();
        var income =
                call(
                        post("/api/income"),
                        owner,
                        Map.of("title", "Salary", "amount", 1000, "category", "Income"),
                        201);
        call(
                put("/api/spending-review/transactions/" + income.get("_id").asString()),
                owner,
                Map.of("value", "good"),
                404);
    }

    @Test
    void foodGuideRequiresOptInAndPersonalRulesOverrideItWithoutRetroactiveWrites()
            throws Exception {
        String token = signup("food-guide@example.com"), other = signup("food-other@example.com");
        var milk = Map.of("description", "milk");
        assertThat(
                        call(post("/api/spending-review/suggest"), token, milk, 200)
                                .get("value")
                                .isNull())
                .isTrue();
        call(
                put("/api/spending-review/preferences"),
                token,
                Map.of("learningEnabled", false, "foodGuideEnabled", true),
                200);
        assertThat(
                        call(post("/api/spending-review/suggest"), token, milk, 200)
                                .get("value")
                                .asString())
                .isEqualTo("good");
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        token,
                                        Map.of("description", "ice cream"),
                                        200)
                                .get("value")
                                .asString())
                .isEqualTo("improve");
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        token,
                                        Map.of("description", "milk and ice cream"),
                                        200)
                                .get("value")
                                .isNull())
                .isTrue();
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        token,
                                        Map.of("description", "milkshake"),
                                        200)
                                .get("value")
                                .isNull())
                .isTrue();
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        token,
                                        Map.of("description", "no ice cream"),
                                        200)
                                .get("value")
                                .isNull())
                .isTrue();
        var rule =
                call(
                        post("/api/spending-review/rules"),
                        token,
                        Map.of("description", "ice cream", "value", "fine"),
                        200);
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        token,
                                        Map.of("description", "ICE CREAM!"),
                                        200)
                                .get("value")
                                .asString())
                .isEqualTo("fine");
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        other,
                                        Map.of("description", "ice cream"),
                                        200)
                                .get("value")
                                .isNull())
                .isTrue();
        call(delete("/api/spending-review/rules/" + rule.get("id").asString()), other, null, 404);
        call(delete("/api/spending-review/rules/" + rule.get("id").asString()), token, null, 204);
        assertThat(call(get("/api/spending-review"), token, null, 200).get("expenseCount").asInt())
                .isZero();
    }

    @Test
    void manualRatingsAreOptionalAndChangedExpenseDetailsInvalidateOldRatings() throws Exception {
        String token = signup("value-edit@example.com");
        var original =
                call(
                        post("/api/expense"),
                        token,
                        Map.of(
                                "title",
                                "milk",
                                "amount",
                                100,
                                "category",
                                "Home foods",
                                "spendingValue",
                                "good"),
                        201);
        String id = original.get("_id").asString();
        var changed =
                call(
                        put("/api/transactions/" + id),
                        token,
                        Map.of("title", "ice cream", "amount", 100, "category", "Home foods"),
                        200);
        assertThat(changed.get("spendingValue").isNull()).isTrue();
        call(
                put("/api/transactions/" + id),
                token,
                Map.of(
                        "title",
                        "ice cream",
                        "amount",
                        100,
                        "category",
                        "Home foods",
                        "spendingValue",
                        "fine"),
                200);
        assertThat(call(get("/api/spending-review"), token, null, 200).get("reviewedCount").asInt())
                .isEqualTo(1);
        call(
                post("/api/income"),
                token,
                Map.of("title", "Salary", "amount", 1000, "spendingValue", "good"),
                400);
    }

    @Test
    void personalLearningUsesOnlyConfirmedOwnedExamplesAndCanBeTurnedOff() throws Exception {
        String token = signup("value-learning@example.com"),
                other = signup("value-other-learning@example.com");
        var tx =
                call(
                        post("/api/expense"),
                        token,
                        Map.of(
                                "title",
                                "weekend ice cream",
                                "amount",
                                100,
                                "category",
                                "Food",
                                "spendingValue",
                                "fine"),
                        201);
        call(
                put("/api/spending-review/preferences"),
                token,
                Map.of("learningEnabled", true, "foodGuideEnabled", false),
                200);
        var suggestion =
                call(
                        post("/api/spending-review/suggest"),
                        token,
                        Map.of("description", "weekend ice cream"),
                        200);
        assertThat(suggestion.get("source").asString()).isEqualTo("personal_history");
        assertThat(suggestion.get("value").asString()).isEqualTo("fine");
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        token,
                                        Map.of(
                                                "description",
                                                "weekend ice cream",
                                                "excludeTransactionId",
                                                tx.get("_id").asString()),
                                        200)
                                .get("value")
                                .isNull())
                .isTrue();
        call(
                put("/api/spending-review/preferences"),
                other,
                Map.of("learningEnabled", true, "foodGuideEnabled", false),
                200);
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        other,
                                        Map.of("description", "weekend ice cream"),
                                        200)
                                .get("value")
                                .isNull())
                .isTrue();
        call(
                put("/api/spending-review/preferences"),
                token,
                Map.of("learningEnabled", false, "foodGuideEnabled", false),
                200);
        assertThat(
                        call(
                                        post("/api/spending-review/suggest"),
                                        token,
                                        Map.of("description", "weekend ice cream"),
                                        200)
                                .get("value")
                                .isNull())
                .isTrue();
    }
}
