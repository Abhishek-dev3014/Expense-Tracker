import assert from "node:assert/strict"
import test from "node:test"
import { coffeePrice, initialSavings, percentOfGoal, samplePeriod, savingsTarget } from "../src/pages/Landing/sampleFinance.js"

test("coffee spending and savings use the same travel goal for comparison", () => {
  assert.equal(percentOfGoal(0), 0)
  assert.equal(percentOfGoal(coffeePrice), 1.8)
  assert.equal(percentOfGoal(20 * coffeePrice), 36)
  assert.equal(percentOfGoal(30 * coffeePrice), 54)
  assert.equal(percentOfGoal(initialSavings), 75)
  assert.equal(percentOfGoal(initialSavings + 500), 80)
  assert.equal(percentOfGoal(savingsTarget), 100)
})

test("the week and month end with the same sample balances", () => {
  const month = samplePeriod(30, [])
  const week = samplePeriod(7, [])
  assert.deepEqual(week.values, month.values.slice(-7))
  assert.equal(month.balance, 48250)
  assert.equal(month.expenses, 12000)
  assert.equal(month.growth.toFixed(1), "12.5")
})

test("sample purchases affect only closing balance and spending in both periods", () => {
  for (const days of [7, 30]) {
    const before = samplePeriod(days, [])
    const after = samplePeriod(days, [{ amount: 1250 }, { amount: 60 }])
    assert.equal(after.balance, before.balance - 1310)
    assert.equal(after.expenses, before.expenses + 1310)
    assert.equal(after.income, before.income)
    assert.deepEqual(after.values.slice(0, -1), before.values.slice(0, -1))
    assert.equal(after.values.at(-1), after.balance)
    assert.equal(after.growth < 0, days === 7)
    assert.deepEqual(samplePeriod(days, []), before)
  }
})
