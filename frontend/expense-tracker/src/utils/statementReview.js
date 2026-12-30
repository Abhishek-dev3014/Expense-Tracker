import { statementDate } from "./importTransactions.js"
import { transactionFields } from "./statementMerchant.js"

export function complete(row) {
  return !!(row.title.trim() && row.title.length <= 200 && row.date && row.date === statementDate(row.date)
    && /^(income|expense)$/.test(row.type) && /^\d{1,12}(?:\.\d{1,2})?$/.test(row.amount) && Number(row.amount) > 0)
}

export function selectable(row, preview) {
  return complete(row) && row.date <= preview.today && preview.categories[row.type].includes(row.category)
}

export function reviewRows(rows, preview) {
  let i = 0
  const result = rows.map(row => {
    const valid = complete(row)
    const s = valid ? preview.suggestions[i++] : null
    if (valid && !s) throw new Error("The preview was incomplete. Try again.")
    const reasons = [...row.reasons]
    if (s?.duplicate) reasons.push(s.duplicate)
    if (s?.reversal) reasons.push(s.reversal)
    if (row.date > preview.today) reasons.push("Future date")
    if (s?.status === "unavailable") reasons.push("AI unavailable")
    else if (!s?.category) reasons.push("Choose a category")
    else if (s.status === "predicted" && !s.ready && !reasons.length) reasons.push("Check AI suggestion")
    const group = s?.duplicate ? "duplicate" : row.transfer || s?.reversal ? "transfer" :
      s?.ready && !reasons.length ? "ready" : "review"
    return { ...row, ...s, reasons, group, selected: group === "ready", category: s?.category || "", remember: false }
  })
  if (i !== preview.suggestions.length || result.some(r => r.selected && !selectable(r, preview)))
    throw new Error("The preview was incomplete. Try again.")
  return result
}

// A corrected row or a concurrent save can introduce a new duplicate. Keep the user's
// edits and choices, and require fresh approval only for the newly matched rows.
export function flagNewMatches(rows, suggestions) {
  let index = 0
  return rows.map(row => {
    if (!row.selected) return row
    const match = suggestions[index++]?.duplicate
    if (!match || row.group === "duplicate") return row
    return { ...row, selected: false, group: "duplicate", reasons: [match, ...row.reasons] }
  })
}

export async function reviewedBatch(rows, preview) {
  const chosen = rows.filter(r => r.selected)
  if (!chosen.length || chosen.some(row => !selectable(row, preview))) throw new Error("Check the selected transactions.")
  const entries = await Promise.all(chosen.map(async row => ({
    transaction: await transactionFields(row), category: row.category,
    acceptDuplicate: row.group === "duplicate", remember: row.remember && row.type === "expense",
  })))
  return { requestId: preview.requestId, entries }
}

export function sumRupees(rows, type) {
  // 1,000 maximum-size rows can exceed Number.MAX_SAFE_INTEGER in paise.
  let total = 0n
  for (const row of rows) {
    if (row.selected && row.type === type) {
      const [whole, fraction = ""] = row.amount.split(".")
      total += BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))
    }
  }
  return "₹" + (total / 100n).toLocaleString("en-IN") + (total % 100n ? "." + String(total % 100n).padStart(2, "0") : "")
}
