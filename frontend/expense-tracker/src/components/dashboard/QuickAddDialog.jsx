import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CornerDownLeft,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react"
import { confirmation, MAX_EXPENSES, requestQuickAdd, reviewSummary } from "../../utils/quickAdd"
import { LoadingIndicator } from "../ui/LoadingState"
import ExpenseVoiceInput from "./ExpenseVoiceInput"
import "../../styles/quick-add.css"

const examples = [
  ["English", "I spent ₹120 on lunch, ₹60 on an auto and ₹250 on groceries."],
  ["Hinglish", "Aaj 120 ka lunch kiya, 60 auto mein aur 250 ki groceries li."],
  ["हिन्दी", "आज १२० रुपये का लंच, ऑटो ६० और किराना २५०"],
]

const statuses = {
  remembered: "Saved rule",
  predicted: "AI suggestion",
  needs_review: "Check category",
  unavailable: "AI unavailable",
  manual: "Your choice",
}

function ExpenseRow({ row, index, preview, update, remove }) {
  const number = index + 1
  return (
    <fieldset className="quick-row">
      <legend className="sr-only">Expense {number}</legend>
      <label className="quick-title">
        Description
        <input
          value={row.title}
          maxLength={200}
          required
          placeholder="What was it?"
          onChange={(e) => update({ title: e.target.value, categoryStatus: "needs_review" })}
        />
      </label>
      <label className="quick-price">
        Amount
        <span>
          ₹
          <input
            inputMode="decimal"
            value={row.amount}
            required
            maxLength={15}
            placeholder="0"
            aria-label={"Amount in rupees for expense " + number}
            onChange={(e) => update({ amount: e.target.value })}
          />
        </span>
      </label>
      <label>
        Category
        <select
          value={row.category}
          onChange={(e) => update({ category: e.target.value, categoryStatus: "manual" })}
        >
          {preview.categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <small data-status={row.categoryStatus}>{statuses[row.categoryStatus]}</small>
      </label>
      <label>
        Date
        <input
          type="date"
          value={row.date || ""}
          required
          min="0001-01-01"
          max={preview.today}
          onChange={(e) => update({ date: e.target.value })}
        />
      </label>
      <button
        type="button"
        className="icon-button quick-remove"
        aria-label={"Remove expense " + number}
        onClick={remove}
      >
        <Trash2 size={16} />
      </button>
    </fieldset>
  )
}

export default function QuickAddDialog({ token, onClose, onSaved }) {
  const dialog = useRef(null)
  const note = useRef(null)
  const heading = useRef(null)
  const request = useRef(null)
  const nextKey = useRef(MAX_EXPENSES)
  const [text, setText] = useState("")
  const [preview, setPreview] = useState(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const [dictating, setDictating] = useState(false)
  const [speechLanguage, setSpeechLanguage] = useState("en-IN")
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(null)
  const { issue, total, duplicate, missingDate } = reviewSummary(rows, preview?.today)
  const saving = busy && !!preview
  const locked = busy || !!retry
  const canSubmit = text.trim() && !busy && !dictating && !issue && !missingDate
  const customNote = text.trim() && !examples.some(([, value]) => value === text)

  function close() {
    if (saving) return
    if (retry) window.dispatchEvent(new Event("transactions-updated"))
    onClose()
  }

  useEffect(() => {
    const modal = dialog.current
    const overflow = document.body.style.overflow
    const previous = document.activeElement
    document.body.style.overflow = "hidden"
    modal.showModal()
    return () => {
      request.current?.abort()
      modal.close()
      document.body.style.overflow = overflow
      previous?.focus()
    }
  }, [])

  useEffect(() => {
    if (preview) heading.current.focus()
    else note.current.focus()
  }, [preview])

  function editText() {
    setError("")
    setPreview(null)
    setRows([])
  }

  function selectExample(value) {
    setText(value)
    setError("")
    note.current.focus()
  }

  function fillYesterday() {
    const day = new Date(preview.today + "T00:00:00Z")
    day.setUTCDate(day.getUTCDate() - 1)
    setRows(rows.map((row) => (row.date ? row : { ...row, date: day.toISOString().slice(0, 10) })))
  }

  function addRow() {
    setRows([
      ...rows,
      {
        key: nextKey.current++,
        title: "",
        amount: "",
        date: preview.today,
        category: "General",
        categoryStatus: "needs_review",
      },
    ])
    requestAnimationFrame(() =>
      dialog.current?.querySelector(".quick-row:last-of-type .quick-title input")?.focus(),
    )
  }

  async function submit(event) {
    event.preventDefault()
    if (request.current || !canSubmit) return
    setBusy(true)
    setError("")
    const controller = new AbortController()
    request.current = controller
    const timeout = setTimeout(() => controller.abort(), 20000)
    const payload = preview ? retry || confirmation(preview.requestId, rows) : { text: text.trim() }
    try {
      const data = await requestQuickAdd(
        preview ? "confirm" : "preview",
        payload,
        token,
        controller.signal,
      )
      if (preview) {
        onSaved(data.count)
      } else {
        setPreview(data)
        setRows(data.expenses.map((row, key) => ({ ...row, key })))
      }
    } catch (err) {
      // The server may already have written rows. Freeze the exact payload for a safe retry.
      if (preview && (!err.status || err.status >= 500 || err.status === 408)) {
        setRetry(payload)
        setError(
          "Save unconfirmed. Retry this batch or check Transactions before entering it again.",
        )
      } else {
        setError(
          err.status
            ? err.message
            : "Couldn’t load the preview. Check your connection and try again.",
        )
      }
    } finally {
      clearTimeout(timeout)
      request.current = null
      setBusy(false)
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="quick-heading"
      className="quick-dialog"
      data-review={!!preview}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <form onSubmit={submit}>
        <header>
          <span className="quick-spark">
            <Sparkles size={22} aria-hidden="true" />
          </span>
          <div>
            <h2 id="quick-heading" tabIndex={-1} ref={heading}>
              {preview ? "Review expenses" : "AI Quick Add"}
            </h2>
            <p>
              {preview
                ? "Check the details and edit anything before saving."
                : "Speak or type your expenses."}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close quick add"
            className="icon-button"
            disabled={saving}
            onClick={close}
          >
            <X size={19} />
          </button>
        </header>

        {preview ? (
          <div className="quick-content">
            <fieldset disabled={locked}>
              <p className="quick-source">{text}</p>
              {duplicate && (
                <p className="quick-warning" role="status">
                  Some expenses have the same name, date and amount. Check for duplicates before
                  saving.
                </p>
              )}
              {missingDate && (
                <div className="quick-warning" role="status">
                  Choose the missing dates.{" "}
                  <button type="button" onClick={fillYesterday}>
                    Use yesterday
                  </button>
                </div>
              )}
              {rows.map((row, index) => (
                <ExpenseRow
                  key={row.key}
                  row={row}
                  index={index}
                  preview={preview}
                  update={(patch) => {
                    setRows(rows.map((item) => (item === row ? { ...item, ...patch } : item)))
                    setError("")
                  }}
                  remove={() => {
                    if (rows.length === 1) editText()
                    else setRows(rows.filter((item) => item !== row))
                    setError("")
                  }}
                />
              ))}
              {rows.length < MAX_EXPENSES && (
                <button type="button" className="quick-add-row" onClick={addRow}>
                  <Plus size={15} /> Add a row
                </button>
              )}
            </fieldset>
          </div>
        ) : (
          <div className="quick-content">
            <ExpenseVoiceInput
              language={speechLanguage}
              onLanguageChange={setSpeechLanguage}
              value={text}
              disabled={busy}
              onActive={setDictating}
              onChange={setText}
              onError={setError}
            />
            <label className="quick-label" htmlFor="quick-note">
              What did you spend?
            </label>
            <div className="quick-note">
              <textarea
                id="quick-note"
                ref={note}
                rows={3}
                maxLength={1000}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                value={text}
                aria-describedby="quick-hint"
                readOnly={busy || dictating}
                placeholder="Lunch 120, auto 60 and groceries 250"
                onChange={(e) => {
                  setText(e.target.value)
                  setError("")
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault()
                    event.currentTarget.form.requestSubmit()
                  }
                }}
              />
              <span>{text.length} / 1,000</span>
            </div>
            <p id="quick-hint">
              Use one ₹ amount per expense. Separate up to {MAX_EXPENSES} expenses with commas or
              new lines. Dates default to today.
            </p>
            <div className="quick-examples">
              <span>Try an example</span>
              {examples.map(([name, value]) => (
                <button
                  type="button"
                  key={name}
                  disabled={busy || dictating || !!customNote}
                  onClick={() => selectExample(value)}
                >
                  {name}
                  <CornerDownLeft size={12} />
                </button>
              ))}
            </div>
          </div>
        )}

        {(error || issue) && (
          <p role="alert" className="quick-error">
            {error || issue}
          </p>
        )}
        <footer>
          {preview ? (
            <>
              {!retry && (
                <button type="button" className="quick-back" disabled={busy} onClick={editText}>
                  <ArrowLeft size={15} /> Edit text
                </button>
              )}
              <span className="quick-total" aria-live="polite">
                Total <strong>{total}</strong>
              </span>
            </>
          ) : (
            <span>
              {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"} + Enter to review
            </span>
          )}
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
            {busy ? (
              <LoadingIndicator>{preview ? "Saving…" : "Reading…"}</LoadingIndicator>
            ) : preview ? (
              <>
                <Check size={16} />
                {retry
                  ? "Retry save"
                  : "Save " + rows.length + (rows.length === 1 ? " expense" : " expenses")}
              </>
            ) : (
              <>
                Review expenses <ArrowRight size={16} />
              </>
            )}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body,
  )
}
