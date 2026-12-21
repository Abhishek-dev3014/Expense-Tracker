import test from "node:test"
import assert from "node:assert/strict"
import { frequentExpenses, localDay, repeatDraft } from "../src/utils/repeatTransaction.js"

const now = new Date(2026, 0, 2, 0, 5)
const expense = (title, daysAgo, fields = {}) => ({
  title, amount: -63.25, category: "Travel", type: "expense",
  date: new Date(2026, 0, 2 - daysAgo).toISOString(), ...fields,
})

test("the draft contains only editable details plus the source day for a duplicate warning", () => {
  const source = Object.freeze(expense(" Uber ", 2, {
    _id: "old", user: "private", categoryHistory: [{}], spendingValue: "good",
    rememberCategory: true, aiConfidence: 1, categoryRuleSaved: true,
  }))
  assert.deepEqual(repeatDraft(source), {
    type: "expense", title: "Uber", amount: 63.25, category: "Travel", sourceDay: "2025-12-31",
  })
  assert.equal(localDay(now), "2026-01-02")
  assert.equal(source.amount, -63.25)
})

test("income is reusable explicitly and excluded from automatic shortcuts", () => {
  const salary = { type: "income", category: "Salary", amount: 50000 }
  const records = [expense("Job", 0, salary), expense("Job", 1, salary)]
  assert.deepEqual(repeatDraft(records[0]), {
    title: "Job", type: "income", amount: 50000, category: "Salary", sourceDay: "2026-01-02",
  })
  assert.deepEqual(frequentExpenses(records, now), [])
})

test("scheduled and shared records never become shortcuts or individual drafts", () => {
  for (const fields of [{ recurringScheduleId: "bill" }, { splitDetails: [{ name: "Friend" }] }]) {
    assert.equal(repeatDraft(expense("Rent", 1, fields)), null)
    assert.deepEqual(frequentExpenses([expense("Rent", 1, fields), expense("Rent", 2)], now), [])
  }
})

test("skip malformed amounts, dates and descriptions", () => {
  for (const fields of [{ title: "" }, { title: " ".repeat(3) }, { title: "x".repeat(201) },
    { date: "invalid" }, { type: "payment" }, { amount: 0 }, { amount: true },
    { amount: -2.123 }, { amount: "oops" }, { amount: 1e12 }]) {
    assert.equal(repeatDraft(expense("Metro", 0, fields)), null)
  }
  assert.equal(repeatDraft(null), null)
})

test("fallback categories request auto-detection while explicit custom choices carry over", () => {
  for (const fields of [{ category: "General" }, { categoryStatus: "unavailable" },
    { categoryStatus: "needs_review" }, { category: null }]) {
    assert.equal(repeatDraft(expense("Metro", 0, fields)).category, "")
  }
  assert.equal(repeatDraft(expense("Metro", 0, { category: "Campus travel" })).category, "Campus travel")
})

test("only two or more distinct local days inside the last 30 days qualify", () => {
  const items = [
    expense("Tea", 1), expense("Tea", 1), expense("Tea", 30), expense("Tea", -1),
    expense("Milk", 29), expense("Milk", 0), expense("One off", 0),
  ]
  assert.deepEqual(frequentExpenses(items, now).map(d => d.title), ["Milk"])
  assert.deepEqual(frequentExpenses([], now), [])
})

test("rank by days then recency, limit to three and take the latest amount regardless of input order", () => {
  const items = [
    expense("Metro", 3), expense("Metro", 1), expense("Metro", 4),
    expense("milk", 7), expense("Milk", 0, { amount: -26 }),
    expense("Milk", 0, { amount: -25, createdAt: now.toISOString() }),
    expense("Tea", 9), expense("Tea", 10), expense("Ｃanteen  lunch", 5), expense("Canteen lunch", 4),
  ]
  for (const rows of [items, [...items].reverse()]) {
    const result = frequentExpenses(rows, now)
    assert.deepEqual(result.map(d => d.title), ["Metro", "Milk", "Canteen lunch"])
    assert.equal(result[1].amount, 25)
  }
})

test("mixed-category shortcuts defer to auto-detection without changing individual entries", () => {
  const rows = [expense("Shop", 0, { category: "Food" }), expense("Shop", 1, { category: "Books" })]
  assert.equal(frequentExpenses(rows, now)[0].category, "")
  assert.equal(repeatDraft(rows[0]).category, "Food")
})
