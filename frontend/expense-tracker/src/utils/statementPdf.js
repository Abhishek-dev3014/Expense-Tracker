import { columnLabels, detectColumns, statementDate } from "./importTransactions.js"

const unsupported = "This PDF layout could not be read safely. Export the statement as CSV."
const dateToken = /(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/. ](?:\d{1,2}|[a-z]{3,9})[-/., ]+\d{2,4}|[a-z]{3,9} \d{1,2},? \d{4})\b/i

function linesOf(items) {
  const sorted = items.filter(i => i.str?.trim()).map(i => ({
    text: i.str.trim(), x: i.transform[4], y: i.transform[5], end: i.transform[4] + i.width,
  })).sort((a, b) => b.y - a.y)
  const lines = []
  for (const item of sorted) {
    if (!lines.length || Math.abs(lines.at(-1)[0].y - item.y) > 2.5) lines.push([])
    lines.at(-1).push(item)
  }
  return lines.map(line => {
    const cells = []
    for (const item of line.sort((a, b) => a.x - b.x)) {
      const prev = cells.at(-1)
      if (prev && item.x - prev.end < (items[0]?.scan ? 9 : 4)) {
        prev.text += (item.x - prev.end > 1 ? " " : "") + item.text
        prev.end = item.end
      } else cells.push(item)
    }
    return cells
  })
}

function tableHeader(line) {
  const headers = line.map(i => i.text)
  const m = detectColumns(headers)
  return m.title && m.date && (m.amount || (m.debit && m.credit))
}

const paymentVerb = /\b(?:paid to|received from|sent to)\b/i
const isDate = cell => statementDate(cell.text) || statementDate(cell.text, "mdy")
function looksLikePayment(line) {
  return line.some(c => paymentVerb.test(c.text)) ||
    (line.some(isDate) && line.some(c => /^(?:[+−(-]?\s*(?:₹|INR|Rs\.?)?\s*[\d,]+(?:\.\d{1,2})?\)?\s*(?:Dr|Cr)?\.?)$/i.test(c.text)))
}

// Require an identifiable table and independent date and amount cells. Never flatten the
// entire page into a sequence of numbers (balances and transaction IDs look like amounts).
function bankTable(lines, columns, previous) {
  const headers = columnLabels(columns.map(i => i.text))
  const m = detectColumns(headers)
  const data = [], warnings = []
  const date = headers.indexOf(m.date), title = headers.indexOf(m.title)
  const money = [m.debit, m.credit, m.amount].map(k => headers.indexOf(k)).filter(n => n >= 0)
  for (const line of lines) {
    const text = line.map(i => i.text).join(" ")
    if (tableHeader(line) || /^(?:[-\s]*(?:opening balance|closing balance|balance brought forward)|page \d+|total[s]? |statement summary|end of statement|(?:this )?statement (?:was )?(?:generated|printed)|generated (?:on|at))\b/i.test(text)) continue
    const row = headers.map(() => "")
    let ambiguous = false
    for (const cell of line) {
      // A right-aligned value can begin left of its heading. Match either common edge.
      const distances = columns.map((h, index) => ({ index,
        distance: Math.min(Math.abs(cell.x - h.x), Math.abs(cell.end - h.end)) }))
        .sort((a,b) => a.distance - b.distance)
      const { index, distance } = distances[0]
      if (money.includes(index) && (distance > 18 || distances[1].distance - distance < 6)) ambiguous = true
      row[index] = (row[index] + " " + cell.text).trim()
    }
    if (row[date] && dateToken.test(row[date])) {
      data.push(row)
      warnings.push(ambiguous ? "Verify PDF column alignment" : "")
    } else if (dateToken.test(text) || money.some(i => /\d/.test(row[i]))) {
      throw new Error(unsupported)
    } else if ((data.length || previous) && row[title] && row.filter(Boolean).length === 1) {
      const last = data.at(-1) || previous
      last[title] += " " + row[title]
    } else if (/\d/.test(text) && !/^page\b/i.test(text)) {
      throw new Error(unsupported)
    }
  }
  return { headers, data, warnings }
}

function paymentList(lines) {
  const data = []
  const blocks = []
  for (const line of lines) {
    const text = line.map(i => i.text).join(" ")
    const day = text.match(dateToken)?.[0]
    if (day && text.startsWith(day) && statementDate(day)) blocks.push({ day, text: "" })
    if (blocks.length) blocks.at(-1).text += " " + text
    else if (/\b(?:paid to|sent to|received from)\b/i.test(text)) throw new Error(unsupported)
  }
  for (const { day, text } of blocks) {
    const parties = [...text.matchAll(/\b(paid to|sent to|received from)\s+(.+?)(?=\s*(?:[+−-]?\s*₹|INR|Rs\.|UPI (?:transaction|ref)|\d{1,2}:\d{2}|$))/gi)]
    const amounts = [...text.matchAll(/([+−-]?)\s*(?:₹|INR|Rs\.)\s*([+-]?[\d,]+(?:\.\d+)?)/gi)]
    if (parties.length !== 1 || amounts.length !== 1) throw new Error(unsupported)
    const [, verb, merchant] = parties[0]
    const ref = text.match(/UPI (?:transaction ID|ref(?:erence)?(?: no)?)[\s:#-]*(\d{8,20})/i)?.[1] || ""
    const status = text.match(/\b(failed|cancelled|reversed|pending|refund(?:ed)?)\b/i)?.[1] || ""
    data.push([day, merchant.trim(), amounts[0][1].replace("−", "-") + amounts[0][2],
      /^received/i.test(verb) ? "Credit" : "Debit", ref, status])
  }
  return { headers: ["Date", "Merchant", "Amount", "Type", "UPI Ref No", "Status"], data, warnings: data.map(() => "") }
}

export function parsePdfPages(pages) {
  let result
  let columns, ended = false
  for (const items of pages) {
    const lines = linesOf(items)
    if (!lines.length) throw new Error("This page has no readable text. For unclear scans, use a CSV export.")
    const text = lines.map(line => line.map(cell => cell.text).join(" "))
    // UPI payment lists sometimes carry a Date / Description / Amount heading,
    // with direction encoded by the verb and metadata printed on separate lines.
    const isList = text.some(s => paymentVerb.test(s)) &&
      text.some(s => /\bUPI (?:transaction ID|ref(?:erence)?(?: no)?)\b/i.test(s)) &&
      !lines.some(line => {
        const m = detectColumns(line.map(c => c.text))
        return m.date && ((m.debit && m.credit) || (m.amount && (m.direction || m.reference)))
      })
    const start = isList ? -1 : lines.findIndex(tableHeader)
    const stop = text.findIndex((s,i) => i > start && /^(?:end of statement|account summary|statement summary)$/i.test(s))
    // A summary may follow transactions on the same page. Do not silently discard
    // integer amounts or another set of transactions after an apparent end marker.
    if (stop >= 0 && lines.slice(stop + 1).some(looksLikePayment)) throw new Error(unsupported)
    if (result && start < 0 && (ended || stop >= 0) && !lines.some(looksLikePayment)) {
      ended = true
      continue
    }
    if (start >= 0) columns = lines[start]
    else if (isList) columns = null
    const body = lines.slice(start + 1, stop < 0 ? undefined : stop)
    if (columns && start < 0) {
      const first = body.findIndex(line => line.some(isDate))
      if (first < 0) throw new Error(unsupported)
      body.splice(0, first)
    }
    const page = columns ? bankTable(body, columns, result?.data.at(-1)) : paymentList(body)
    if (!page.data.length || (result && JSON.stringify(result.headers) !== JSON.stringify(page.headers))) throw new Error(unsupported)
    ended = stop >= 0
    result ??= { headers: page.headers, data: [], warnings: [] }
    result.data.push(...page.data)
    result.warnings.push(...page.warnings)
    if (result.data.length > 1000) throw new Error("Import up to 1,000 transactions at a time.")
  }
  if (!result) throw new Error(unsupported)
  if (pages.some(page => page.some(i => i.scan))) {
    result.scanned = true
    result.warnings = result.data.map(() => "Scanned PDF · Check every field")
  }
  return result
}

export async function readStatementPdf(file, password, { scan, progress } = {}) {
  const [pdf, worker] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password,
    isEvalSupported: false, useWorkerFetch: false, stopAtErrors: true })
  const pages = []
  let scanner
  try {
    const document = await task.promise
    if (document.numPages > 50) throw new Error("Choose a PDF of up to 50 pages.")
    let count = 0, scans = 0
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n)
      let { items } = await page.getTextContent()
      if (!items.some(i => i.str?.trim())) {
        if (!scan) throw Object.assign(new Error("Page " + n + " has no selectable text. Try reading the scan on this device."), { name: "ScanRequired" })
        if (++scans > 10) throw new Error("Choose a smaller PDF with up to 10 scanned pages.")
        progress?.("Reading scan " + n + " of " + document.numPages + "…")
        scanner ??= await (await import("./statementScan.js")).openScanner()
        items = await scanner.read(page)
      }
      count += items.length
      if (count > 100000) throw new Error("Too much text to process. Export a smaller statement.")
      pages.push(items)
      page.cleanup()
    }
    return parsePdfPages(pages)
  } finally {
    await scanner?.close()
    await task.destroy()
  }
}
