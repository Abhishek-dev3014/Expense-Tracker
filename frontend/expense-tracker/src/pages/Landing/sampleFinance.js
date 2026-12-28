// Local walkthrough only. All periods end today and share the same closing balance.
export const initialSavings = 7500
export const savingsTarget = 10000
export const coffeePrice = 180

export function percentOfGoal(amount) {
  return Math.round(amount / savingsTarget * 1000) / 10
}

const balances = [
  42890, 43200, 43180, 43800, 44100, 43720, 43600, 44360, 44550, 45100,
  45020, 44700, 44900, 45750, 46100, 45800, 45300, 45420, 46000, 46600,
  46400, 46800, 47500, 47400, 46950, 47100, 47700, 47620, 47900, 48250,
]

export function samplePeriod(days, purchases) {
  const extra = purchases.reduce((total, purchase) => total + purchase.amount, 0)
  const values = balances.slice(-days)
  const expenses = (days === 7 ? 2700 : 12000) + extra
  const balance = values.at(-1) - extra
  values[days - 1] = balance
  const change = balance - values[0]
  return { values, balance, expenses, income: expenses + change, growth: change / values[0] * 100 }
}
