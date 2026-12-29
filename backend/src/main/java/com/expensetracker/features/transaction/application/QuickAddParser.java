package com.expensetracker.features.transaction.application;

import com.expensetracker.features.transaction.dto.CreateTransactionRequest;
import com.expensetracker.features.transaction.dto.QuickAdd;
import com.expensetracker.shared.error.ApiException;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;

/** Ground every draft in a single explicit INR amount. Never drop an unparsed clause. */
final class QuickAddParser {
    private QuickAddParser() {}

    // Protect Indian and international digit groups before treating other commas as separators.
    private static final Pattern GROUP_OR_COMMA =
            Pattern.compile("(?<![\\d.])\\d{1,3}(?:(?:,\\d{2})+|(?:,\\d{3})*),\\d{3}(?!\\d)|,");
    private static final Pattern SEPARATOR =
            Pattern.compile(
                    "(?iuU)[;\\n+।&]|\\b(?:and|then|aur|और|फिर|phir|fir|uske\\s+baad|उसके\\s+बाद)\\b|(?<!rs\\.)(?<=\\.)\\s+");
    private static final Pattern DATE =
            Pattern.compile(
                    "(?iuU)\\b(?:day before yesterday|yesterday|today|aaj|aj|kal|आज|कल|"
                            + "\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}/\\d{4})\\b");
    private static final Pattern OTHER_DAY =
            Pattern.compile(
                    "(?iuU)\\b(?:tomorrow|parso[n]?|परसों|last night|last week|"
                            + "monday|tuesday|wednesday|thursday|friday|saturday|sunday|"
                            + "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun[e]?|jul[y]?|aug(?:ust)?|"
                            + "sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b");
    private static final Pattern NOT_EXPENSE =
            Pattern.compile(
                    "(?iuU)\\b(?:income|salary|earned|received|credited|deposit|refund(?:ed)?|cashback|"
                            + "reimbursed|transfer(?:red)?|total|balance|वेतन|सैलरी|मिले|मिला|मिली|कुल|"
                            + "र[िी]फ(?:ं|न्)ड|कैश\\s*बैक|आमदनी|कमाई|ट्रांसफर|"
                            + "(?:वापि?स|[wv]aa?p[ai]s)\\s+(?:आय[ाेी]|आ[ईए]|मिल[ाेी]|aa?y[aei]|aayi|mil[aei])|"
                            + "(?:rent|kiraa?ya|किराया|रेंट|भाड़ा|bhaa?da)\\s+mila)\\b");
    private static final Pattern MONEY =
            Pattern.compile(
                    "(?iuU)(?<![\\p{L}\\d.])(?:₹|rs\\.?|inr)?\\s*(\\d{1,12}(?:\\.\\d{1,2})?)"
                            + "(?!\\d|\\.\\d)(?:\\s*(?:(?:rupees?|rs\\.?|inr|rupay[ae]?|rupaiye|rupe|र[ुू]प(?:ये|ए|या|ीस|ीज़?)|रु)\\b|₹))?(?![\\p{L}\\p{M}])");
    private static final Pattern UNSUPPORTED =
            Pattern.compile(
                    "(?iuU)[\\d\\p{Sc}%=/]|\\b(?:usd|eur|gbp|aed|cad|aud|jpy|dollars?|euros?|pounds?|minus|hundred|thousand|lakhs?|crore|sau|ha[zj]aa?r|सौ|हज़?ार|लाख|करोड़|माइनस|ऋणात्मक)\\b");
    private static final Pattern NEGATIVE =
            Pattern.compile("(?iu)[-−]\\s*(?:₹|rs\\.?|inr)?\\s*\\d");
    // A count with a unit is not a price, even when it is the only number heard.
    private static final String UNIT =
            "cups?|pieces?|kg|grams?|litres?|liters?|kilos?|कप|किलो|ग्राम|लीटर|लिटर|गिलास|पैकेट|पीस|दर्ज़?न";
    private static final Pattern MEASUREMENT = Pattern.compile("(?iuU)\\d\\s*(?:" + UNIT + ")\\b");
    private static final Pattern QUANTITY =
            Pattern.compile(
                    "(?iuU)\\b(?:plus|each|per|times|x|items?|tickets?|people|persons?|प्रति|"
                            + UNIT
                            + ")\\b");
    private static final Pattern FILLER =
            Pattern.compile(
                    "(?iuU)\\b(?:i|we|paid|spent|spend|bought|got|purchased|on|for|at|in|to|an?|the|"
                            + "maine|mene|ka|ki|ke|mein|me|pe|par|liye|liya|li|kiya|diye|diya|kharch|kharcha|kiye|"
                            + "मैंने|का|की|के|में|पर|लिए|लिये|लिया|ली|किया|दिए|दिये|दिया|खर्च|खर्चा|किए|किये)\\b");

    static List<CreateTransactionRequest> parse(String text, LocalDate today) {
        var input = Normalizer.normalize(text, Normalizer.Form.NFKC).strip();
        var normalized = new StringBuilder();
        input.codePoints()
                .forEach(
                        c ->
                                normalized.appendCodePoint(
                                        Character.isDigit(c) ? '0' + Character.digit(c, 10) : c));
        input =
                GROUP_OR_COMMA
                        .matcher(normalized)
                        .replaceAll(m -> m.group().equals(",") ? ";" : m.group());
        if (NOT_EXPENSE.matcher(input).find())
            throw ApiException.badRequest(
                    "Include purchases only. Leave out income, refunds, transfers and totals.");
        if (OTHER_DAY.matcher(input).find())
            throw ApiException.badRequest("Use today, yesterday or a date such as 18/12/2026.");

        var dates = DATE.matcher(input).results().toList();
        // One date applies to the whole note, even when it comes at the end.
        LocalDate day = dates.size() == 1 ? resolve(dates.getFirst().group(), today) : today;
        var result = new ArrayList<CreateTransactionRequest>();
        for (String part : SEPARATOR.split(input)) {
            if (part.isBlank()) continue;
            var date = DATE.matcher(part);
            if (date.find()) {
                day = resolve(date.group(), today);
                if (date.find()) throw ApiException.badRequest("Use one date per expense.");
                part = date.replaceAll(" ").strip();
                if (part.isEmpty()) continue;
            }
            parsePurchases(part, day, result);
        }
        if (result.isEmpty()) throw unclear(0);
        return result;
    }

    private static void parsePurchases(
            String part, LocalDate day, List<CreateTransactionRequest> result) {
        boolean grouped = part.contains(",");
        String text = part.replace(",", "").replaceAll("(?<=\\d)/-(?=\\s|$)", "");
        var amounts = MONEY.matcher(text).results().toList();
        if (amounts.isEmpty() || NEGATIVE.matcher(text).find() || MEASUREMENT.matcher(text).find())
            throw unclear(result.size());
        if (result.size() + amounts.size() > QuickAdd.LIMIT)
            throw ApiException.badRequest("Review up to " + QuickAdd.LIMIT + " expenses at once.");

        // Dictation can omit commas. Accept a consistent order ("tea 20 bus 60" or
        // "20 tea 60 bus") only when every amount has its own description.
        var prefix = description(text.substring(0, amounts.getFirst().start()));
        var suffix = description(text.substring(amounts.getLast().end()));
        boolean amountFirst = prefix.isEmpty();
        if (amounts.size() > 1
                && (amountFirst == suffix.isEmpty() || QUANTITY.matcher(text).find()))
            throw unclear(result.size());
        // "Tea 20,120 auto" could mean two purchases. Never infer a single ₹20,120 here.
        if (grouped && !amountFirst && !suffix.isEmpty()) throw unclear(result.size());

        for (int i = 0; i < amounts.size(); i++) {
            var match = amounts.get(i);
            var amount = new BigDecimal(match.group(1));
            int from = i == 0 ? 0 : amounts.get(i - 1).end();
            int to = i == amounts.size() - 1 ? text.length() : amounts.get(i + 1).start();
            String rest;
            if (amounts.size() == 1)
                rest = text.substring(0, match.start()) + " " + text.substring(match.end());
            else if (amountFirst) rest = text.substring(match.end(), to);
            else rest = text.substring(from, match.start());
            var title = description(rest);
            if (amount.signum() <= 0
                    || UNSUPPORTED.matcher(rest).find()
                    || title.length() > 200
                    || title.codePoints().noneMatch(Character::isLetter))
                throw unclear(result.size());
            result.add(
                    new CreateTransactionRequest(
                            title, amount, null, day == null ? null : day.toString(), "expense"));
        }
    }

    // Only trim conversational words at the edges. Keep "lunch at the office" intact.
    private static String description(String text) {
        var words = text.replaceAll("^[\\s.:!?-]+|[\\s.:!?-]+$", "").split("(?U)\\s+");
        int start = 0, end = words.length;
        while (start < end && FILLER.matcher(words[start]).matches()) start++;
        while (start < end && FILLER.matcher(words[end - 1]).matches()) end--;
        return String.join(" ", Arrays.asList(words).subList(start, end));
    }

    private static ApiException unclear(int index) {
        return ApiException.badRequest(
                "Check expense "
                        + (index + 1)
                        + ". Give each purchase a name and one positive ₹ amount, separated by commas. Try “Lunch 120, auto 60”.");
    }

    private static LocalDate resolve(String raw, LocalDate today) {
        try {
            var date =
                    switch (raw.toLowerCase(Locale.ROOT)) {
                        case "today", "aaj", "aj", "आज" -> today;
                        case "yesterday" -> today.minusDays(1);
                        case "day before yesterday" -> today.minusDays(2);
                        case "kal", "कल" -> null;
                        default -> {
                            if (!raw.contains("/")) yield LocalDate.parse(raw);
                            var parts = raw.split("/");
                            yield LocalDate.of(
                                    Integer.parseInt(parts[2]),
                                    Integer.parseInt(parts[1]),
                                    Integer.parseInt(parts[0]));
                        }
                    };
            if (date != null && (date.isAfter(today) || date.getYear() < 1))
                throw ApiException.badRequest("Choose an expense date up to today.");
            return date;
        } catch (DateTimeException e) {
            throw ApiException.badRequest(
                    "Check the date. Use day/month/year, for example 18/12/2026.");
        }
    }
}
