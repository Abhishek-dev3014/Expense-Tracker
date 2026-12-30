import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import axios from "axios"
import toast from "react-hot-toast"
import { ArrowLeft, ArrowRight, CheckCircle2, Copy, FileSpreadsheet, FileUp, LockKeyhole, RefreshCcw, ScanSearch, X } from "lucide-react"
import { LoadingIndicator } from "../ui/LoadingState"
import { BASE_URL } from "../../utils/apiPaths"
import { decodeStatementCsv, mappingFields, parseStatementCsv, statementRows, suggestMapping } from "../../utils/importTransactions"
import { readStatementPdf } from "../../utils/statementPdf"
import { transactionFields } from "../../utils/statementMerchant"
import { applyPayeeCategory, complete, flagNewMatches, payeeGroups, reviewRows, reviewedBatch, selectable, sumRupees } from "../../utils/statementReview"
import "../../styles/statement-import.css"

const names = { title: "Merchant or description", date: "Transaction date", amount: "Amount", debit: "Debit", credit: "Credit",
  direction: "Transaction type", reference: "Reference ID", status: "Payment status", currency: "Currency" }
const groups = [
  ["ready", "Ready", CheckCircle2], ["duplicate", "Possible duplicates", Copy],
  ["transfer", "Transfers & refunds", RefreshCcw], ["review", "Needs review", ScanSearch],
]
const pageSize = 12

async function request(action, body, token) {
  if (!token || localStorage.getItem("token") !== token)
    throw new Error("Your session changed. Close this review and open the statement again.")
  const { data } = await axios.post(`${BASE_URL}/api/transactions/import/${action}`, body, {
    timeout: 30000, headers: { Authorization: "Bearer " + token },
  })
  return data
}

function ColumnMapping({ file, table, mapping, setMapping }) {
  const change = name => e => setMapping({ ...mapping, [name]: e.target.value })
  const fields = mappingFields(mapping.type)
  const column = field => (
    <label key={field}>{names[field]}
      <select value={mapping[field]} onChange={change(field)}>
        <option value="">{fields.includes(field) ? "Choose a column" : "None"}</option>
        {table.headers.map(h => <option key={h}>{h}</option>)}
      </select>
      <small>{table.data[0][table.headers.indexOf(mapping[field])] || "—"}</small>
    </label>
  )
  return <>
    <div className="si-file"><FileSpreadsheet size={22}/><strong>{file.name}</strong><span>{table.data.length} rows</span></div>
    <p>Check the columns against the first transaction below. Amounts are in Indian rupees.</p>
    {table.scanned && <p className="si-note">We read a scanned page. Compare the row count and each payment with the statement. No rows will be preselected.</p>}
    {table.headerless && <p className="si-note">No header row detected. Choose the columns using the examples below. The first payment is included.</p>}
    {table.headers.some(h => / \[\d+\]$/.test(h)) && <p className="si-note">Repeated headings are numbered. For debit or credit, use the column next to the transaction amount. The balance may have its own indicator.</p>}
    <div className="si-fields">
      <label>Date format<select value={mapping.order} onChange={change("order")}>
        <option value="dmy">Day / Month / Year</option><option value="mdy">Month / Day / Year</option>
      </select><small>ISO dates are detected automatically</small></label>
      <label>Payment format<select value={mapping.type} onChange={change("type")}>
        <option value="">Choose how to read amounts</option>
        <option value="split">Separate debit and credit</option>
        <option value="column">Amount with a type column</option>
        <option value="signed">Signed amounts (− expense, + income)</option>
        <option value="expense">All expenses</option>
        <option value="income">All income</option>
      </select></label>
      {fields.map(column)}
    </div>
    <details className="si-optional"><summary>Reference, payment status and currency</summary>
      <div className="si-fields">{["reference", "status", "currency"].map(column)}</div>
    </details>
    <p className="si-note"><LockKeyhole size={16}/>Preview sends cleaned transaction details and hashed references to FinTrack. Your file and PDF password stay on this device.</p>
  </>
}

function ReviewItem({ row, update, preview }) {
  const [open, setOpen] = useState(false)
  const allowed = selectable(row, preview)
  const change = key => e => {
    const value = e.target.value
    update({ [key]: value, selected: false, status: "manual", ...(key === "type" ? { category: "", remember: false } : {}) })
  }
  const hint = row.status === "predicted" ? "AI score " + Math.round(row.score * 100) + "%" :
    row.status === "remembered" ? "Saved rule" : row.status === "salary" ? "Payroll" : ""
  const selectLabel = row.group === "duplicate" ? "Import duplicate" : "Include"
  return <article className="si-row" data-selected={row.selected}>
    <div className="si-line">
      <button className="si-description" aria-expanded={open} onClick={() => setOpen(!open)}>
        <strong>{row.title || "Missing merchant"}</strong>
        <small>{row.date || "Check date"} · {row.category || "Uncategorized"}{hint && " · " + hint}</small>
      </button>
      <b className="si-price" data-type={row.type}>
        {row.amount ? (row.type === "income" ? "+" : row.type === "expense" ? "−" : "") +
          "₹" + Number(row.amount).toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "Check amount"}
      </b>
      <button className="si-edit" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Edit"}</button>
      <label className="si-select"><input type="checkbox" disabled={!allowed} checked={row.selected}
        aria-label={selectLabel + " row " + (row.index + 1)} onChange={e => update({ selected: e.target.checked })}/>
        {row.selected ? "Included" : selectLabel}</label>
    </div>
    {!open && row.categoryOnly && !row.category && !row.individual && <div className="si-quick">
      <select aria-label={"Choose category for row " + (row.index + 1)} value="" onChange={e => {
        if (e.target.value) update({ category: e.target.value, status: "manual", reasons: [] })
      }}>
        <option value="">Choose category</option>
        {preview.categories[row.type].map(c => <option key={c}>{c}</option>)}
      </select>
    </div>}
    {!open && (!row.categoryOnly || row.category || row.individual || row.status === "unavailable") && row.reasons.length > 0 &&
      <p className="si-reason">{row.reasons.join(" · ")}</p>}
    {open && <div className="si-editor">
      <p>Row {row.index + 1} · {row.original}</p>
      {row.reasons.length > 0 && <p className="si-reason">Flagged for {row.reasons.join(" · ")}</p>}
      <div className="si-fields">
        <label>Merchant<input maxLength={200} value={row.title} onChange={change("title")}/></label>
        <label>Date<input type="date" min="1900-01-01" max={preview.today} value={row.date} onChange={change("date")}/></label>
        <label>Amount (₹)<input inputMode="decimal" maxLength={15} value={row.amount} onChange={change("amount")}/></label>
        <label>Type<select value={row.type} onChange={change("type")}><option value="">Choose type</option>
          <option value="expense">Expense</option><option value="income">Income</option></select></label>
        <label>Category<select aria-label="Category" value={row.category} onChange={change("category")}>
          <option value="">Choose category</option>
          {preview.categories[row.type]?.map(c => <option key={c}>{c}</option>)}
        </select></label>
      </div>
      {row.type === "expense" && <label className="si-select"><input type="checkbox" checked={row.remember}
        onChange={e => update({ remember: e.target.checked })}/>Remember this category for the same merchant and replace any previous rule</label>}
      <div className="si-decision">
        {!allowed && <span>Complete all fields with a positive amount and a date up to today.</span>}
        <button className="si-edit" onClick={() => { update({ selected: false }); setOpen(false) }}>Skip</button>
        <button className="si-action" disabled={!allowed} onClick={() => { update({ selected: true }); setOpen(false) }}>{selectLabel}</button>
      </div>
    </div>}
  </article>
}

function PayeeReview({ items, preview, setRows }) {
  const first = items[0]
  const card = useRef(null)
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState(first.category)
  const [remember, setRemember] = useState(false)
  const included = !!first.beforePayee
  useEffect(() => {
    if (open) card.current?.scrollIntoView({ block: "nearest" })
  }, [open])
  const separate = () => setRows(rows => rows.map(r => items.includes(r) ? { ...r, individual: true, beforePayee: undefined } : r))
  const undo = () => setRows(rows => rows.map(r => items.includes(r) ? r.beforePayee : r))
  return <article className="si-row si-payee" data-selected={included} ref={card}>
    <div className="si-line">
      <button className="si-description" aria-expanded={open} onClick={() => setOpen(!open)}>
        <strong>{first.title}</strong>
        <small>{items.length} {first.type === "expense" ? "payments" : "credits"} · {included ? first.category :
          first.inspectTransfers ? "Check transfer recipient" : first.status === "unavailable" ? "AI unavailable" : "Same payee"}</small>
      </button>
      <b className="si-price" data-type={first.type}>{first.type === "expense" ? "−" : "+"}{sumRupees(items, first.type, true)}</b>
      <button className="si-edit" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Review"}</button>
      {included ? <button className="si-edit" onClick={undo}>Included · Undo</button> :
        <small>{first.inspectTransfers ? "Check separately" : "Not included"}</small>}
    </div>
    {open && <div className="si-editor">
      <ul className="si-payment-list" aria-label="Payments with this name">
        {items.map(row => <li key={row.index}><span>Row {row.index + 1} · {row.date}</span>
          <b>{sumRupees([row], row.type, true)}</b></li>)}
      </ul>
      {first.inspectTransfers ? <p>Check each transfer before including it. Leave these rows out if they moved money between your accounts.</p> :
        !included && <>
          <p>Bank names can be shortened. Use one category only if all {items.length} payments had the same purpose.</p>
          <label>Category for {items.length} payments
            <select value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">Choose category</option>
              {preview.categories[first.type].map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          {first.type === "expense" && <label className="si-select"><input type="checkbox" checked={remember}
            onChange={e => setRemember(e.target.checked)}/>Remember this exact name for future expenses and replace any previous rule</label>}
        </>}
      <div className="si-decision">
        <button className="si-edit" onClick={separate}>Review separately</button>
        {!included && first.categoryOnly && <button className="si-action" disabled={!category} onClick={() => {
          setRows(rows => applyPayeeCategory(rows, items, preview, category, remember))
          setOpen(false)
        }}>Include {items.length} payments</button>}
      </div>
    </div>}
  </article>
}

function Review({ rows, setRows, preview }) {
  const [filter, setFilter] = useState(rows.some(r => !r.selected) ? "flagged" : "ready")
  const [page, setPage] = useState(0)
  const [together, setTogether] = useState(true)
  const visible = rows.filter(r => filter === "all" || (filter === "flagged" ? r.group !== "ready" : r.group === filter))
  const groupsByPayee = payeeGroups(visible)
  const cards = together ? groupsByPayee : visible.map(r => [r])
  const currentPage = Math.min(page, Math.max(0, Math.ceil(cards.length / pageSize) - 1))
  const select = value => { setPage(0); setFilter(value) }
  return <>
    <div className="si-groups">
      {groups.map(group => {
        const [key, name, Icon] = group
        return <button key={key} data-group={key} aria-pressed={filter === key} onClick={() => select(key)}>
        <strong><Icon size={17}/>{rows.filter(r => r.group === key).length}</strong>{name}
      </button>
      })}
    </div>
    <p>Only ready rows are preselected. Check flagged payments or leave them out. No existing transactions will be changed.</p>
    <div className="si-filter"><select aria-label="Show transactions" value={filter} onChange={e => select(e.target.value)}>
      <option value="flagged">All flagged rows</option><option value="all">All transactions</option>
      {groups.map(([key, name]) => <option value={key} key={key}>{name}</option>)}
    </select>
      {filter === "ready" && <button className="si-edit" onClick={() => {
        const selected = visible.some(r => !r.selected && selectable(r, preview))
        setRows(rows.map(r => r.group === "ready" ? { ...r, selected: selected && selectable(r, preview) } : r))
      }}>{visible.some(r => !r.selected) ? "Select ready" : "Clear ready"}</button>}
      <span>{visible.length} rows</span></div>
    {groupsByPayee.length < visible.length && <label className="si-select si-together">
      <input type="checkbox" checked={together} onChange={e => { setTogether(e.target.checked); setPage(0) }}/>
      Group repeated names · {visible.length} transactions in {groupsByPayee.length} review cards
    </label>}
    <div className="si-list" key={filter + currentPage}>
      {!visible.length && <p>No transactions in this group.</p>}
      {cards.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(items => {
        const row = items[0]
        return items.length > 1 ? <PayeeReview key={"payee-" + row.index} {...{items, preview, setRows}}/> :
          <ReviewItem key={row.index} row={row} preview={preview} update={patch => setRows(prev => prev.map(r =>
            r.index === row.index ? { ...r, ...patch, individual: true, beforePayee: undefined } : r))}/>
      })}
    </div>
    {cards.length > pageSize && <div className="si-pages">
      <button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</button>
      <span>Page {currentPage + 1} of {Math.ceil(cards.length / pageSize)}</span>
      <button disabled={(currentPage + 1) * pageSize >= cards.length} onClick={() => setPage(currentPage + 1)}>Next</button>
    </div>}
  </>
}

function StatementDialog({ onClose, onRefresh }) {
  const dialog = useRef(null)
  const [session] = useState(() => localStorage.getItem("token"))
  const picker = useRef(null)
  const [file, setFile] = useState(null)
  const [table, setTable] = useState(null)
  const [mapping, setMapping] = useState({})
  const [preview, setPreview] = useState(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState("")
  const [passwordNeeded, setPasswordNeeded] = useState(false)
  const [scan, setScan] = useState(false)
  const [scanNeeded, setScanNeeded] = useState(false)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(null)
  const [revision, setRevision] = useState(0)
  const count = rows.filter(r => r.selected).length
  const step = preview ? 3 : table ? 2 : 1

  useEffect(() => {
    const modal = dialog.current
    modal.showModal()
    return () => modal.close()
  }, [])

  async function read(input, password, useScan = scan) {
    if (!input || busy) return
    setBusy("Reading file…")
    setFile(input)
    setPasswordNeeded(false)
    setScanNeeded(false)
    setError("")
    try {
      if (!/\.(csv|tsv|pdf)$/i.test(input.name)) throw new Error("Choose a CSV, TSV or PDF statement.")
      if (input.size > 5 * 1024 * 1024) throw new Error("Choose a file smaller than 5 MB.")
      const parsed = /\.pdf$/i.test(input.name) ? await readStatementPdf(input, password, { scan: useScan, progress: setBusy }) :
        parseStatementCsv(decodeStatementCsv(await input.arrayBuffer()))
      setMapping(suggestMapping(parsed))
      setTable(parsed)
    } catch (e) {
      if (e.name === "PasswordException") {
        setPasswordNeeded(true)
        if (password) setError("That password did not unlock the file.")
      } else {
        setScanNeeded(e.name === "ScanRequired")
        setError(e.message || "Could not read the statement. Try a CSV export.")
      }
    } finally { setBusy("") }
  }

  async function analyze() {
    if (busy) return
    setBusy("Checking transactions…")
    setError("")
    try {
      const local = statementRows(table, mapping)
      const entries = await Promise.all(local.filter(complete).map(transactionFields))
      const data = await request("preview", { entries }, session)
      setRows(reviewRows(local, data))
      setPreview(data)
    } catch (e) { setError(e.response?.data?.message || e.message || "Could not check transactions.") }
    finally { setBusy("") }
  }

  async function save() {
    if (busy) return
    setBusy("Importing…")
    setError("")
    let body
    try {
      body = retry || await reviewedBatch(rows, preview)
      const receipt = await request("confirm", body, session)
      if (receipt?.count !== count) throw new Error("Check your transactions before starting a new import.")
      toast.success(`Imported ${count} ${count === 1 ? "transaction" : "transactions"}.`)
      if (receipt.unsavedRules) toast.error("Some merchant rules could not be saved.")
    } catch (e) {
      if (body && !retry && e.response?.status === 409) {
        const fresh = await request("preview", { entries: body.entries.map(entry => entry.transaction) }, session).catch(() => null)
        if (fresh?.suggestions?.length === count) {
          const checked = flagNewMatches(rows, fresh.suggestions)
          if (checked.some((r, i) => r !== rows[i])) {
            setRows(checked)
            setRevision(revision + 1)
            setError("New matches were deselected. Check possible duplicates before confirming.")
            setBusy("")
            return
          }
        }
      }
      const uncertain = body && localStorage.getItem("token") === session && (!e.response || e.response.status >= 500)
      setRetry(uncertain ? body : null)
      setError(uncertain ? "Import status is uncertain. Retry this same selection safely or check Transactions." :
        e.response?.data?.message || e.message || "Could not import.")
      setBusy("")
      return
    }
    onClose()
    onRefresh()
  }

  function back() {
    setError("")
    if (preview) { setPreview(null); setRows([]) }
    else { setTable(null); setFile(null); setPasswordNeeded(false) }
  }

  return createPortal(<dialog ref={dialog} className="si-dialog" data-step={step} aria-labelledby="si-title"
    onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <header>
      <div><small>Statement import · Step {step} of 3</small>
        <h2 id="si-title">{preview ? "Review transactions" : table ? "Check your columns" : "Import a statement"}</h2></div>
      <button aria-label="Close import" disabled={!!busy} onClick={onClose}><X size={20}/></button>
    </header>
    <div key={step + "-" + revision} className="si-content" inert={!!busy || !!retry}>
      {preview ? <Review rows={rows} setRows={setRows} preview={preview}/> :
        table ? <ColumnMapping {...{ table, file, mapping, setMapping }}/> :
        passwordNeeded ? <form className="si-unlock" onSubmit={e => { e.preventDefault(); read(file, e.currentTarget.elements.password.value) }}>
          <p>Unlock {file.name} locally. Your password stays in this browser.</p>
          <label>PDF password<input name="password" type="password" required autoComplete="off"/></label>
          <button className="si-action">Unlock PDF</button>
        </form> : <>
          <p>Bring in your bank or UPI payments. FinTrack suggests categories and flags possible duplicates, refunds and transfers.</p>
          <input hidden ref={picker} type="file" accept=".csv,.tsv,.pdf,application/pdf,text/csv,text/tab-separated-values" aria-label="Statement file"
            onChange={e => { read(e.target.files[0]); e.target.value = "" }}/>
          <button className="si-drop" onClick={() => picker.current.click()} onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); read(e.dataTransfer.files[0]) }}>
            <FileUp size={30}/><strong>Choose a file or drop it here</strong><span>CSV, TSV or PDF · Up to 5 MB</span>
          </button>
          <p>Up to 1,000 transactions or 50 PDF pages.</p>
          <label className="si-select"><input type="checkbox" checked={scan} onChange={e => setScan(e.target.checked)}/>
            Read scanned pages on this device (English, up to 10 pages)</label>
          <p className="si-note"><LockKeyhole size={16}/>Your statement stays on this device. Nothing is saved until you confirm.</p>
        </>}
    </div>
    {error && <p className="si-error" role="alert">{error}</p>}
    {preview && <div className="si-total" aria-live="polite">
      <strong>{count} selected · {rows.length - count} skipped</strong>
      <span>Expenses {sumRupees(rows, "expense")}</span><span>Income {sumRupees(rows, "income")}</span>
    </div>}
    {(step > 1 || busy || passwordNeeded || scanNeeded) && <footer>
      {scanNeeded && <button className="si-action" onClick={() => { setScan(true); read(file, undefined, true) }}>
        Read this scan <ScanSearch size={16}/></button>}
      {(step > 1 || passwordNeeded) && <button className="si-edit" disabled={!!busy || !!retry} onClick={back}>
        <ArrowLeft size={15}/>{preview ? "Columns" : "Change file"}</button>}
      {busy ? <LoadingIndicator>{busy}</LoadingIndicator> : step > 1 &&
        <button className="si-action" onClick={preview ? save : analyze} disabled={!!preview && count === 0}>
          {retry ? "Retry import" : preview ? `Import ${count} selected` : "Review transactions"}<ArrowRight size={16}/>
        </button>}
    </footer>}
  </dialog>, document.body)
}

export default function ImportModal({ isOpen, ...props }) {
  return isOpen ? <StatementDialog {...props}/> : null
}
