import { extractMerchant } from "./statementMerchant.js"

const headings = {
  date: ["transaction date", "txn date", "tran date", "trans date", "date", "date time", "posting date", "posted date", "value date", "transaction date time", "transaction date and time", "txn date time", "txn dt", "trans dt", "booking date", "transaction timestamp"],
  title: ["merchant name", "merchant", "narration", "description", "transaction details", "particulars", "details", "remarks", "payee", "transaction description", "title", "transaction remarks", "transaction particulars", "transaction narration", "txn description", "beneficiary name", "paid to", "memo"],
  debit: ["withdrawal amt", "withdrawal", "withdrawals", "debit amount", "debit amt", "debit", "dr", "paid out", "money out", "withdrawal amount", "withdrawal dr", "debit dr", "outflow"],
  credit: ["deposit amt", "deposit", "deposits", "credit amount", "credit amt", "credit", "cr", "paid in", "money in", "deposit amount", "deposit cr", "credit cr", "inflow"],
  amount: ["amount", "amount rs", "amt", "transaction amount", "txn amount", "net amount", "amount inr"],
  direction: ["dr cr", "cr dr", "debit credit", "credit debit", "transaction type", "type", "direction", "txn type", "debit credit indicator", "dr cr flag", "transaction direction"],
  reference: ["upi transaction id", "upi ref no", "utr", "utr no", "transaction id", "reference no", "reference number", "ref no", "rrn", "upi reference number", "chq ref no", "txn id"],
  status: ["transaction status", "status", "txn status"],
  currency: ["currency", "currency code"],
}
const key = s => s.toLowerCase().replace(/\b(?:inr|rs|dd[ /.-]mm[ /.-]yyyy)\b/g, "").replace(/[^a-z0-9]+/g, "")
const aliases = Object.fromEntries(Object.entries(headings).map(([field, names]) => [field, names.map(key)]))

// Keep positions stable even when a bank repeats headings or leaves spacer cells blank.
export function columnLabels(cells) {
  const used = new Set()
  return cells.map((text, i) => {
    const name = text.trim() || "Column " + (i + 1)
    let label = name, n = 1
    while (used.has(label.toLowerCase())) label = name + " [" + (++n) + "]"
    used.add(label.toLowerCase())
    return label
  })
}

export function detectColumns(headers) {
  const normalized = headers.map(s => key(s.replace(/ \[\d+\]$/, "")))
  const mapping = {}
  for (const [field, names] of Object.entries(aliases)) {
    const i = names.map(h => normalized.indexOf(h)).find(n => n >= 0)
    // Keep repeated headings selectable, but require a choice when they are indistinguishable.
    const unique = i >= 0 && normalized.lastIndexOf(normalized[i]) === i
    mapping[field] = unique ? headers[i] : ""
  }
  // A second Dr/Cr often describes the balance. Use only the marker next to Amount.
  const amount = headers.indexOf(mapping.amount)
  const markers = normalized.flatMap((h,i) => aliases.direction.includes(h) ? [i] : [])
  const transactionMarkers = markers.filter(i => !normalized[i-1]?.includes("balance"))
  if (amount >= 0 && markers.length) {
    const explicit = transactionMarkers.filter(i => /^(?:drcr|crdr|debitcredit|creditdebit)/.test(normalized[i]))
    const candidates = explicit.length ? explicit : transactionMarkers
    const adjacent = candidates.filter(i => Math.abs(i - amount) === 1)
    const choices = adjacent.length ? adjacent : candidates
    mapping.direction = choices.length === 1 ? headers[choices[0]] : ""
  }
  mapping.type = mapping.debit && mapping.credit ? "split" : mapping.direction ? "column" : "signed"
  mapping.order = "dmy"
  return mapping
}

function csvRows(source, separator) {
  const rows = []
  let row = [], cell = "", quoted = false
  for (let i = 0; i <= source.length; i++) {
    const ch = source[i] ?? "\n"
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && (ch === separator || ch === "\n" || ch === "\r")) {
      row.push(cell.trim())
      cell = ""
      if (row.length > 150) throw new Error("Please export a table with up to 150 columns.")
      if (ch !== separator) {
        if (row.some(Boolean)) rows.push(row)
        row = []
        if (rows.length > 1100) throw new Error("Import up to 1,000 transactions at a time.")
      }
    } else cell += ch
  }
  if (quoted) throw new Error("A quoted CSV field is incomplete.")
  return rows
}

export function decodeStatementCsv(buffer) {
  const bytes = new Uint8Array(buffer)
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" :
    bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8"
  return new TextDecoder(encoding).decode(bytes)
}

function containsDate(cells) {
  return cells.some(s => s && s.length <= 35 && (statementDate(s) || statementDate(s, "mdy")))
}

export function parseStatementCsv(text) {
  const declared = text.match(/^\uFEFF?sep=([,;\t|])(?:\r\n?|\n)/i)
  const source = declared ? text.slice(declared[0].length) : text.replace(/^\uFEFF/, "")
  if (/[\0\uFFFD]/.test(source)) throw new Error("Export your statement as UTF-8 CSV.")
  let best, error
  for (const delimiter of declared ? [declared[1]] : [",", ";", "\t", "|"]) {
    if (!source.includes(delimiter)) continue
    let rows
    try { rows = csvRows(source, delimiter) } catch (e) { error ||= e; continue }
    for (let i = 0; i < rows.length; i++) {
      const cells = rows[i]
      if (cells.length < 2) continue
      const sameWidth = rows[i + 1]?.length === cells.length
      // Stop looking for a header once a payment appears. A merchant named
      // "Credit" or a header repeated on a later page must never hide earlier rows.
      if (containsDate(cells) && cells.filter(Boolean).length >= 3 && cells.some(s => money(s)?.amount)
          && !/^(?:from|statement period|opening balance|as of|as on)\b/i.test(cells.find(Boolean))) {
        const score = sameWidth && containsDate(rows[i + 1]) ? 6 : 1
        if (!best || score > best.score) best = { rows, first: i, score }
        break
      }
      const m = detectColumns(cells)
      const score = (m.date ? 10 : 0) + (m.title ? 6 : 0) + (m.amount || m.debit || m.credit ? 6 : 0) +
        (sameWidth ? 2 : 0) + (sameWidth && containsDate(rows[i + 1]) ? 6 : 0)
      if (!best || score > best.score) best = { rows, first: i, score }
      if (m.date && m.title && (m.amount || m.debit || m.credit)) break
    }
  }
  if (!best) throw error || new Error("No table found. Choose a comma, tab, semicolon or pipe-separated file.")
  const { rows, first } = best
  const raw = rows[first]
  const headerless = containsDate(raw) && !detectColumns(raw).date
  const headers = columnLabels(headerless ? raw.map(() => "") : raw)
  const data = []
  let footer = false
  const warnings = []
  for (const row of rows.slice(first + (headerless ? 0 : 1))) {
    const label = row.find(Boolean) || ""
    if (!headerless && row.length === raw.length && row.every((v,i) => v === raw[i])) continue
    if (/^[-=_* ]+$/.test(row.join(""))) continue
    const dated = containsDate(row)
    if (/^(?:opening balance|balance brought forward)\b/i.test(label) && !dated) continue
    if (/^(?:closing balance|account summary|statement summary|end of statement|grand total|total (?:debits?|credits?|transactions?))\b/i.test(label)
      && !dated) { footer = true; continue }
    if (footer && !dated && row.filter(Boolean).length === 1) continue
    if (dated) footer = false
    // Tolerate omitted trailing blanks, never shift cells across a missing separator.
    if (row.slice(headers.length).some(Boolean) || row.length < 2 || (row.length < headers.length && !dated))
      throw new Error("Each transaction must have the same columns as the heading row. Check row " + (first + data.length + 2) + ".")
    if (row.length < headers.length && raw.slice(row.length).some(Boolean)) warnings[data.length] = "Check missing CSV columns"
    data.push(headers.map((_,i) => row[i] || ""))
  }
  if (!data.length) throw new Error("No transactions found under the column headings.")
  if (data.length > 1000) throw new Error("Import up to 1,000 transactions at a time.")
  return { headers, data, ...(warnings.length ? { warnings } : {}), ...(headerless ? { headerless: true } : {}) }
}

const months = "january february march april may june july august september october november december".split(" ")
export function statementDate(value, order = "dmy") {
  const text = value.trim().replace(/[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s?[ap]m|Z|[+-]\d\d:\d\d)?$/i, "")
  const parts = text.toLowerCase().split(/[-/.,\s]+/)
  if (parts.length !== 3) return ""
  let [day, month, year] = parts
  if (/^\d{4}$/.test(day)) [year, day] = [day, year]
  else if (/^[a-z]+$/.test(day) || (order === "mdy" && /^\d+$/.test(month))) [day, month] = [month, day]
  if (/^[a-z]+$/.test(month)) month = String(months.findIndex(m => [m, m.slice(0, 3)].includes(month === "sept" ? "sep" : month)) + 1)
  if (/^\d{2}$/.test(year)) year = "20" + year
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year) || +year < 1900) return ""
  const iso = [year, month.padStart(2, "0"), day.padStart(2, "0")].join("-")
  return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso) ? iso : ""
}

function direction(s) {
  if (/^(?:d|dr\.?|debit(?:ed)?|outflow|withdrawal|sent|paid|expense|payment)$/i.test(s.trim())) return "expense"
  if (/^(?:c|cr\.?|credit(?:ed)?|inflow|deposit|received|income)$/i.test(s.trim())) return "income"
  return ""
}

// Keep a decimal string through review and the JSON boundary.
function money(raw) {
  if (!raw || raw === "-") return { amount: "", type: "" }
  const s = raw.replace(/^−/, "-").replace(/^([+(-]?)\s*(?:₹|INR|Rs\.?)\s*/i, "$1").trim()
  const m = s.match(/^([+-]|\()?\s*(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(\.\d{1,2})?\s*(\))?\s*(dr|cr|debit|credit)?\.?$/i)
  if (!m || (m[1] === "(") !== !!m[4]) return null
  const sign = m[1] ? (m[1] === "+" ? "income" : "expense") : ""
  const marker = direction(m[5] || "")
  if (sign && marker && sign !== marker) return null
  const amount = m[2].replaceAll(",", "").replace(/^0+(?=\d)/, "") + (m[3] || "")
  if (amount.split(".")[0].length > 12) return null
  return { amount: +amount > 0 ? amount : "", type: marker || sign }
}

export function mappingFields(mode) {
  if (mode === "split") return ["date", "title", "debit", "credit"]
  return ["date", "title", "amount", ...(mode === "column" ? ["direction"] : [])]
}
export function checkMapping(mapping) {
  const fields = mappingFields(mapping.type).map(f => mapping[f])
  if (fields.some(f => !f) || !mapping.type) throw new Error("Choose the date, description and payment columns.")
  const all = [...fields, mapping.reference, mapping.status, mapping.currency].filter(Boolean)
  if (new Set(all).size !== all.length) throw new Error("Choose a different column for each field.")
}

export function suggestMapping({ headers, data }) {
  const m = detectColumns(headers)
  if (!m.date && data.length) {
    const sample = data.slice(0, 10)
    const dates = headers.filter((_, i) => sample.every(row => statementDate(row[i]) || statementDate(row[i], "mdy")))
    if (dates.length === 1) m.date = dates[0]
  }
  if (m.date) {
    const values = data.map(row => row[headers.indexOf(m.date)]).filter(Boolean)
    if (values.some(v => !statementDate(v)) && values.every(v => statementDate(v, "mdy"))) m.order = "mdy"
  }
  if (m.type === "signed" && m.amount) {
    const values = data.map(row => money(row[headers.indexOf(m.amount)])).filter(v => v?.amount)
    if (values.some(v => !v.type) && !data.some(row => /^\s*[₹\s]*(?:rs\.?|inr)?\s*[-−(]\s*\d/i.test(row[headers.indexOf(m.amount)]))) m.type = ""
  }
  return m
}

function amountFields(read, mode) {
  if (mode === "split") {
    const dr = money(read("debit")), cr = money(read("credit"))
    if (!dr || !cr || !!dr.amount === !!cr.amount || dr.type === "income" || cr.type === "expense") return {}
    return dr.amount ? { amount: dr.amount, type: "expense" } : { amount: cr.amount, type: "income" }
  }
  const parsed = money(read("amount"))
  if (!parsed) return {}
  const type = mode === "column" ? direction(read("direction")) :
    mode === "signed" ? parsed.type || "income" : mode
  return { amount: parsed.amount, type: parsed.type && parsed.type !== type ? "" : type }
}

export function statementRows({ headers, data, warnings = [] }, mapping) {
  checkMapping(mapping)
  if (data.length > 1000) throw new Error("Import up to 1,000 transactions at a time.")
  const narrative = headers.find(h => /^(narration|description|transactiondetails|particulars|remarks)$/.test(key(h)))
  return data.map((cells, index) => {
    const read = name => cells[headers.indexOf(mapping[name])] || ""
    const source = read("title")
    const merchant = extractMerchant(source, read("reference"))
    // A dedicated merchant field can hide a refund or a payment reference in the narration.
    const note = narrative && narrative !== mapping.title ? cells[headers.indexOf(narrative)] : ""
    const context = note ? extractMerchant(note) : null
    merchant.id ||= context?.id || ""
    merchant.transfer ||= context?.transfer || ""
    const date = statementDate(read("date"), mapping.order)
    const { amount = "", type = "" } = amountFields(read, mapping.type)
    const currency = read("currency")
    const foreign = !!currency && !/^(?:inr|rs\.?|₹)$/i.test(currency)
    const status = read("status")
    const marker = (note || source).match(/^UPI[/-](DR|CR)[/-]/i)?.[1]
    const reasons = [
      warnings[index],
      foreign && "Non-INR currency",
      status && !/^(success(?:ful)?|completed|posted|cleared|settled|paid)$/i.test(status) && "Check payment status",
      !merchant.title && "Missing merchant",
      !date && "Check date",
      !amount && "Check amount",
      !type && "Check debit or credit",
      marker && direction(marker) !== type && "UPI direction disagrees with amount",
      merchant.reason,
      context?.reason,
      type === "expense" && (merchant.salary || context?.salary) && "Check salary debit",
    ].filter(Boolean)
    // Only transaction fields and a one-way reference digest leave the browser.
    return { ...merchant, date, amount: foreign ? "" : amount, type, index, reasons: [...new Set(reasons)],
      original: [...mappingFields(mapping.type).map(read), note, status, currency].filter(Boolean).join(" · ") }
  })
}

export function importTransactions(headers, data, mapping) {
  return statementRows({ headers, data }, mapping).map(row => {
    const { title, amount, type, date } = row
    if (!title || !amount || !date || !["income", "expense"].includes(type))
      throw new Error(`Check the description, amount and date on CSV row ${row.index + 2}.`)
    return { title, amount: Number(amount), type, date: date + "T00:00:00.000Z" }
  })
}
