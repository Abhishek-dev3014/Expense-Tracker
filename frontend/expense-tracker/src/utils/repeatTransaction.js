// Keep the add flow independent of the original record, its rating and its ID.
export function repeatDraft(tx) {
  if (!["expense", "income"].includes(tx?.type) || tx.recurringScheduleId ||
      tx.splitDetails?.length || !tx.date || !Number.isFinite(Date.parse(tx.date))) return null
  const title = typeof tx.title === "string" ? tx.title.trim() : ""
  const amount = Math.abs(Number(tx.amount))
  if (!title || title.length > 200 || !["string", "number"].includes(typeof tx.amount) ||
      !Number.isFinite(amount) || amount < 0.01 ||
      amount >= 1e12 || Number(amount.toFixed(2)) !== amount) return null

  const category = typeof tx.category === "string" ? tx.category.trim() : ""
  const uncertain = tx.type === "expense" &&
    (["needs_review", "unavailable"].includes(tx.categoryStatus) || category.toLowerCase() === "general")
  return {
    type: tx.type,
    title,
    amount,
    category: uncertain || category.length > 40 ? "" : category,
    sourceDay: localDay(new Date(tx.date)),
  }
}

export function localDay(date) {
  const pad = (n) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function descriptionKey(title) {
  return title.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase()
}

// Count distinct local days to avoid promoting duplicate entries or a single busy day.
export function frequentExpenses(transactions, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const groups = new Map()
  for (const tx of transactions) {
    if (tx?.type !== "expense") continue
    const date = Date.parse(tx.date)
    if (!(date >= start && date < end)) continue
    const draft = repeatDraft(tx)
    if (!draft) continue
    const key = descriptionKey(draft.title)
    const group = groups.get(key) ?? { days: new Set(), categories: new Set(), latest: -Infinity }
    group.days.add(draft.sourceDay)
    group.categories.add(descriptionKey(draft.category))
    const created = Date.parse(tx.createdAt) || 0
    if (date > group.latest || (date === group.latest && created > group.created)) {
      group.latest = date
      group.created = created
      group.draft = draft
    }
    groups.set(key, group)
  }
  return [...groups.values()]
    .filter(({ days }) => days.size >= 2)
    .sort((a, b) => b.days.size - a.days.size || b.latest - a.latest || b.created - a.created)
    .slice(0, 3)
    // For mixed-purpose merchants, let the user's current rules and model decide.
    .map(({ draft, categories }) => categories.size > 1 ? { ...draft, category: "" } : draft)
}
