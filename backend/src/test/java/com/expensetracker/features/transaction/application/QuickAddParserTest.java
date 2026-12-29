package com.expensetracker.features.transaction.application;

import static org.assertj.core.api.Assertions.*;

import com.expensetracker.features.transaction.dto.CreateTransactionRequest;
import com.expensetracker.shared.error.ApiException;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class QuickAddParserTest {
    private static final LocalDate DAY = LocalDate.of(2026, 1, 1);

    @Test
    void readsMixedOrderAmountsAndCalendarDatesWithoutRounding() {
        var drafts =
                QuickAddParser.parse(
                        "Yesterday I spent ₹1,250.50 on lunch, auto 60 and Rs. 250 for groceries today",
                        DAY);
        assertThat(drafts)
                .extracting(CreateTransactionRequest::title)
                .containsExactly("lunch", "auto", "groceries");
        assertThat(drafts)
                .extracting(CreateTransactionRequest::date)
                .containsExactly("2025-12-31", "2025-12-31", "2026-01-01");
        assertThat(drafts.getFirst().amount()).isEqualByComparingTo("1250.50");
        assertThat(QuickAddParser.parse("Rent 1,20,000 on 30/12/2025", DAY).getFirst().amount())
                .isEqualByComparingTo("120000");
        assertThat(QuickAddParser.parse("Tea 10 and bus 100 yesterday", DAY))
                .extracting(CreateTransactionRequest::date)
                .containsOnly("2025-12-31");
    }

    @Test
    void acceptsConsistentSpokenListsWithoutPunctuation() {
        for (var note :
                java.util.List.of(
                        "tea 20 auto 60 lunch 120",
                        "I spent 20 on tea 60 on auto 120 on lunch",
                        "tea 20₹, auto 60 and lunch 120")) {
            var drafts = QuickAddParser.parse(note, DAY);
            assertThat(drafts)
                    .extracting(CreateTransactionRequest::title)
                    .containsExactly("tea", "auto", "lunch");
            assertThat(drafts)
                    .extracting(row -> row.amount().toPlainString())
                    .containsExactly("20", "60", "120");
        }
    }

    @Test
    void readsFastDictationWithRupeeVariantsAndSpokenSeparators() {
        for (var note :
                java.util.List.of(
                        "चाय ₹20 दूध ₹50 बिजली ₹500",
                        "चाय २० रूपये फिर दूध ५० रुपीस उसके बाद बिजली ५०० रुपये",
                        "चाय 20 rupaiye phir दूध 50 rupe uske baad बिजली 500 rupay")) {
            var drafts = QuickAddParser.parse(note, DAY);
            assertThat(drafts)
                    .extracting(CreateTransactionRequest::title)
                    .containsExactly("चाय", "दूध", "बिजली");
            assertThat(drafts)
                    .extracting(row -> row.amount().toPlainString())
                    .containsExactly("20", "50", "500");
        }
    }

    @Test
    void handlesRupeeSuffixesAndPreservesMeaningfulWords() {
        var rows =
                QuickAddParser.parse(
                        "I paid INR 1,000 for lunch at the office, auto 60/- and chai 25 rs", DAY);
        assertThat(rows)
                .extracting(CreateTransactionRequest::title)
                .containsExactly("lunch at the office", "auto", "chai");
        assertThat(rows)
                .extracting(row -> row.amount().toPlainString())
                .containsExactly("1000", "60", "25");
    }

    @Test
    void hindiDigitsAndAmbiguousDaysArePreservedForReview() {
        var rows = QuickAddParser.parse("कल ३० रुपये की चाय और ऑटो ६०", DAY);
        assertThat(rows).extracting(CreateTransactionRequest::title).containsExactly("चाय", "ऑटो");
        assertThat(rows).extracting(CreateTransactionRequest::date).containsOnlyNulls();
        assertThat(rows.getFirst().amount()).isEqualByComparingTo("30");
        assertThat(QuickAddParser.parse("kal auto 120", DAY).getFirst().date()).isNull();
    }

    @Test
    void keepsThePurchaseContextWhenTrimmingHindiAndRomanizedSpeech() {
        var rows =
                QuickAddParser.parse(
                        "आज मैंने चाय पर २० रुपये खर्च किए, ऑटो का किराया ८० दिया aur 500 rupaye ka mobile recharge kiya",
                        DAY);
        assertThat(rows)
                .extracting(CreateTransactionRequest::title)
                .containsExactly("चाय", "ऑटो का किराया", "mobile recharge");
        assertThat(rows)
                .extracting(row -> row.amount().toPlainString())
                .containsExactly("20", "80", "500");
        assertThat(rows).extracting(CreateTransactionRequest::date).containsOnly(DAY.toString());
    }

    @Test
    void supportsAmountFirstHinglishAndNewlines() {
        var drafts =
                QuickAddParser.parse(
                        "Aaj 120 ka lunch kiya, 60 auto mein aur 250 ki groceries li.", DAY);
        assertThat(drafts)
                .extracting(CreateTransactionRequest::title)
                .containsExactly("lunch", "auto", "groceries");
        assertThat(QuickAddParser.parse("chai 20\ncab ₹30; snacks 20.50", DAY)).hasSize(3);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "tea 0",
                "rent -50",
                "coffee ₹-30",
                "coffee -INR 30",
                "tea 20,120 auto",
                "lunch 50 AED",
                "rent 2 thousand",
                "tea 20 and lunch",
                "tea 100.222",
                "tea 50 200",
                "tea 20 plus 50",
                "tea 2 cups 100",
                "चाय 2 कप 100",
                "चाय 2 छोटे कप 100",
                "दूध 2 लीटर 120",
                "दूध २ लीटर",
                "chai 2 cups",
                "चावल 5 किलो 250",
                "sabzi 2 kilo 100",
                "चाय माइनस 50",
                "किराया 5 हज़ार",
                "kiraya 5 hazar",
                "chai 50 phir doodh",
                "2 coffees 50 each",
                "tea 20 50 lunch",
                "00",
                "₹100",
                "tea 120 and 20",
                "1/1/2027 tea 20",
                "31/02/2025 food 60",
                "tea 20 tomorrow",
                "salary 500",
                "refund 90",
                "चाय २० और ज़ोमैटो का रिफंड २००",
                "किराने के 500 रुपये वापस आए",
                "रिचार्ज पर कैशबैक ४०",
                "वेतन 30000",
                "chai ke 20 wapas mile",
                "kiraya mila 5000",
                "भाई को ट्रांसफर ३००",
                "coffee $50",
                "12/01 tea 50",
                "snacks 1234567890123",
                "today",
                "tea 20, lunch 120, total 140"
            })
    void rejectsUnsafeOrIncompleteNotes(String note) {
        assertThatThrownBy(() -> QuickAddParser.parse(note, DAY)).isInstanceOf(ApiException.class);
    }

    @Test
    void boundsTheNumberOfDrafts() {
        assertThatThrownBy(() -> QuickAddParser.parse("bus 60, ".repeat(13), DAY))
                .isInstanceOf(ApiException.class);
    }
}
