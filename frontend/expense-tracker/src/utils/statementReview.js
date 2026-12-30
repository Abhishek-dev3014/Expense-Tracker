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
    // Only a missing/uncertain category can be resolved in bulk. Keep the original
    // extraction flags separate from the reasons added by the category predictor.
    const categoryOnly = group === "review" && valid && !row.reasons.length && row.date <= preview.today
      && !s?.duplicate && !s?.reversal && !row.transfer && !s?.ready
    const inspectTransfers = group === "review" && valid && row.reasons.length === 1
      && row.reasons[0] === "Check transfer recipient" && row.date <= preview.today
    return { ...row, ...s, reasons, group, selected: group === "ready", category: s?.category || "", remember: false,
      categoryOnly, inspectTransfers }
  })
  if (i !== preview.suggestions.length || result.some(r => r.selected && !selectable(r, preview)))
    throw new Error("The preview was incomplete. Try again.")
  return result
}

// Use the same exact description normalization as the user's category rules.
// A bank code, payment gateway or missing payee cannot identify who was paid.
const genericPayee = /^(?:web upi|upi|payment|unknown|transfer|cash|[a-z]{4} bank|ubin|sbin|hdfc|icic|axis|paytm|phonepe|google pay|amazon pay)$/i

export function payeeGroups(rows) {
  const groups = new Map()
  for (const row of rows) {
    const title = row.title.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase()
    const eligible = row.group === "review" && (row.categoryOnly || row.inspectTransfers) &&
      !row.individual && (!row.selected || row.beforePayee) && !genericPayee.test(title)
    const source = row.beforePayee || row
    const key = eligible ? JSON.stringify([title, row.type, source.category, source.status, row.inspectTransfers, row.selected]) : row.index
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.values()]
}

export function applyPayeeCategory(rows, group, preview, category, remember = false) {
  const first = group[0]
  if (group.length < 2 || !preview.categories[first.type]?.includes(category) ||
      !group.every(r => r.categoryOnly && !r.selected && !r.individual && r.group === "review" &&
        r.type === first.type && selectable({ ...r, category }, preview))) return rows
  // Recheck membership against the current draft, including any individual edits.
  const current = payeeGroups(rows).find(items => items[0] === first)
  if (current?.length !== group.length || !current.every((row,i) => row === group[i])) return rows
  const affected = new Set(group)
  return rows.map(row => affected.has(row) ? {
    ...row, beforePayee: row, category, selected: true, status: "manual", reasons: [],
    remember: remember && row.type === "expense",
  } : row)
}

// A corrected row or a concurrent save can introduce a new duplicate. Keep the user's
// edits and choices, and require fresh approval only for the newly matched rows.
export function flagNewMatches(rows, suggestions) {
  let index = 0
  return rows.map(row => {
    if (!row.selected) return row
    const match = suggestions[index++]?.duplicate
    if (!match || row.group === "duplicate") return row
    return { ...row, selected: false, group: "duplicate", categoryOnly: false, beforePayee: undefined,
      reasons: [match, ...row.reasons] }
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

export function sumRupees(rows, type, includeSkipped = false) {
  // 1,000 maximum-size rows can exceed Number.MAX_SAFE_INTEGER in paise.
  let total = 0n
  for (const row of rows) {
    if ((row.selected || includeSkipped) && row.type === type) {
      const [whole, fraction = ""] = row.amount.split(".")
      total += BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))
    }
  }
  return "₹" + (total / 100n).toLocaleString("en-IN") + (total % 100n ? "." + String(total % 100n).padStart(2, "0") : "")
}
