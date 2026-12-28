import { BASE_URL } from "./apiPaths.js"

export const MAX_EXPENSES = 12
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

// The server accepts up to 12 digits and two decimal places. Even a full
// batch fits in safe integer paise. Keep the original strings for submission.
function paise(value) {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) return 0
  const [whole, fraction = ""] = value.split(".")
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"))
}

export function reviewSummary(rows, today) {
  let issue = ""
  let duplicate = false
  let total = 0
  let invalidAmount = false
  let missingDate = false
  const seen = new Set()
  for (const row of rows) {
    const amount = paise(row.amount)
    total += amount
    if (!row.title.trim()) issue ||= "Enter a description for each expense."
    if (!amount) invalidAmount = true
    if (!row.date) missingDate = true
    if (row.date > today || (row.date && row.date < "0001-01-01"))
      issue ||= "Choose a date up to today."
    const key = JSON.stringify([row.title.trim().toLowerCase(), amount, row.date])
    if (seen.has(key)) duplicate = true
    seen.add(key)
  }
  if (invalidAmount) issue ||= "Use positive amounts with up to 12 digits and 2 decimal places."
  return {
    issue,
    missingDate,
    duplicate,
    total: invalidAmount ? "—" : currency.format(total / 100),
  }
}

export function confirmation(requestId, rows) {
  return {
    requestId,
    expenses: rows.map(({ title, amount, date, category }) => ({
      title: title.trim(),
      amount,
      date,
      category,
    })),
  }
}

function validPreview(data) {
  const isoDate = /^\d{4}-\d{2}-\d{2}$/
  return (
    typeof data?.requestId === "string" &&
    data.requestId.length > 0 &&
    isoDate.test(data.today) &&
    Array.isArray(data.categories) &&
    data.categories.every((name) => typeof name === "string" && name.trim()) &&
    Array.isArray(data.expenses) &&
    data.expenses.length > 0 &&
    data.expenses.length <= MAX_EXPENSES &&
    data.expenses.every(
      (row) =>
        typeof row?.title === "string" &&
        row.title.trim() &&
        typeof row.amount === "string" &&
        paise(row.amount) > 0 &&
        (row.date === null || isoDate.test(row.date)) &&
        data.categories.includes(row.category),
    )
  )
}

export async function requestQuickAdd(action, body, token, signal) {
  const response = await fetch(BASE_URL + "/api/transactions/quick-add/" + action, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 404 || response.status === 405)
      throw Object.assign(new Error("The expense service needs to be updated to use Quick Add."), {
        status: response.status,
      })
    const message = response.status === 401 ? "Please sign in again." : data?.message
    const error = new Error(message || "Couldn’t process these expenses. Please try again.")
    error.status = response.status
    throw error
  }
  if (action === "confirm") {
    if (data?.requestId !== body.requestId || data?.count !== body.expenses.length)
      throw new Error("Incomplete save response.")
  } else if (!validPreview(data)) {
    throw Object.assign(new Error("Couldn’t read the preview. Please try again."), { status: 502 })
  }
  return data
}
