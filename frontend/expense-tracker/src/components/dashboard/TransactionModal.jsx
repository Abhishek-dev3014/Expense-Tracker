import { useEffect, useRef, useState } from "react"
import { descriptionKey, localDay } from "../../utils/repeatTransaction"
import CategorySelect from "./CategorySelect"
import SpendingValueField from "./SpendingValueField"
import { X, ArrowRight } from "lucide-react"
import { LoadingIndicator } from "../ui/LoadingState"
export default function TransactionModal({
  type,
  transaction,
  draft,
  onClose,
  onSubmit,
}) {
  const dialog = useRef(null)
  const amountInput = useRef(null)
  const [categorySaving, setCategorySaving] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const initial = transaction ?? draft
  const [selectedCategory, setSelectedCategory] = useState(initial?.category ?? "")
  const [usingCopiedCategory, setUsingCopiedCategory] = useState(Boolean(draft?.category))
  const [remember, setRemember] = useState(false)
  const [description, setDescription] = useState(initial?.title ?? "")
  const [spendingValue, setSpendingValue] = useState(
    transaction?.spendingValue || "unreviewed",
  )
  const income = type === "income"
  const [initialDate] = useState(() => localDay(transaction ? new Date(transaction.date) : new Date()))
  const [date, setDate] = useState(initialDate)
  const [amount, setAmount] = useState(initial ? String(Math.abs(initial.amount)) : "")
  const sameEntry = draft && date === draft.sourceDay && Number(amount) === draft.amount &&
    descriptionKey(description) === descriptionKey(draft.title)
  useEffect(() => {
    const element = dialog.current
    const previousFocus = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    element.showModal()
    amountInput.current.focus()
    if (draft) amountInput.current.select()
    return () => {
      element.close()
      document.body.style.overflow = overflow
      previousFocus?.focus()
    }
  }, [draft])
  const submit = async (event) => {
    event.preventDefault()
    if (saving || categorySaving) return
    setSaving(true)
    setError("")
    try {
      await onSubmit({
        title: description.trim(),
        amount: Number(amount),
        category: selectedCategory,
        ...(!income && {
          rememberCategory: Boolean(selectedCategory && remember),
          spendingValue,
        }),
        date: transaction && date === initialDate ? transaction.date : date,
      })
    } catch (err) {
      setError(err.message || "Something went wrong. Please try again.")
      setSaving(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className={draft ? "transaction-dialog repeat-dialog" : "transaction-dialog"}
      aria-labelledby="transaction-dialog-title"
      onKeyDown={(event) => {
        if (event.key !== "Tab") return
        const items = [
          ...dialog.current.querySelectorAll(
            "button:enabled, input:enabled, select:enabled, textarea:enabled",
          ),
        ]
        const first = items[0]
        const last = items[items.length - 1]
        if (!first) {
          event.preventDefault()
          return
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving && !categorySaving) onClose()
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !saving && !categorySaving) {
          const rect = dialog.current.getBoundingClientRect()
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            onClose()
        }
      }}
    >
      <div className="dialog-title">
        <h2 id="transaction-dialog-title">
          {transaction ? "Edit" : "Add"} {type}
        </h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          disabled={saving || categorySaving}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      {draft ? (
        <p className={sameEntry ? "repeat-note repeat-warning" : "repeat-note"} role="status">
          {sameEntry
            ? "Same date, amount and description. Save only if this is a separate payment."
            : "Check the amount and date. Saving creates a new entry."}
        </p>
      ) : (
        <p style={{ color: "var(--muted)", fontSize: 12, marginBottom: 24 }}>
          Keep your financial picture up to date.
        </p>
      )}
      <form onSubmit={submit}>
        <fieldset disabled={saving}>
          <label className="form-field" htmlFor="transaction-amount">
            Amount (₹)
            <input
              ref={amountInput}
              id="transaction-amount"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={amount}
              inputMode="decimal"
              required
              onChange={(e) => {
                setAmount(e.target.value)
                setSpendingValue("unreviewed")
              }}
              style={{ fontSize: 27, fontWeight: 600 }}
            />
          </label>
          <label className="form-field" htmlFor="transaction-notes">
            Description
            <input
              id="transaction-notes"
              name="notes"
              value={description}
              onChange={(e) => {
                if (usingCopiedCategory && descriptionKey(e.target.value) !== descriptionKey(draft.title)) {
                  setUsingCopiedCategory(false)
                  setSelectedCategory("")
                }
                if (descriptionKey(e.target.value) !== descriptionKey(description)) setRemember(false)
                setDescription(e.target.value)
                setSpendingValue("unreviewed")
              }}
              placeholder={
                income ? "e.g. October salary" : "e.g. Groceries for the week"
              }
              required
              maxLength={200}
            />
          </label>
          {!income && !selectedCategory && (
            <p className="field-hint mb-3">
              Auto-detect uses your category rules first, then the model.
            </p>
          )}
          {transaction?.categoryStatus === "remembered" && (
            <p className="field-hint">
              This category came from your personal rule. Choose another
              category to change only this expense, or remember the new choice
              for future matches.
            </p>
          )}
          {transaction?.categoryStatus === "unavailable" && (
            <p role="status">
              Auto-categorization was unavailable. Select Auto-detect to try
              again, or choose a category.
            </p>
          )}
          {transaction?.categoryStatus === "needs_review" && (
            <p role="status">
              This description needs review. Add detail and select Auto-detect,
              or choose a category.
            </p>
          )}
          <div className="transaction-details-grid">
            <CategorySelect
              type={type}
              defaultValue={initial?.category ?? ""}
              value={selectedCategory}
              onBusyChange={setCategorySaving}
              onValueChange={(value) => {
                setUsingCopiedCategory(false)
                setSelectedCategory(value)
                setRemember(false)
                if (value !== selectedCategory) setSpendingValue("unreviewed")
              }}
            />
            <label className="form-field" htmlFor="transaction-date">
              Date
              <input
                id="transaction-date"
                name="date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
          </div>
          {!income && (
            <SpendingValueField
              description={description}
              value={spendingValue}
              onChange={setSpendingValue}
              excludeTransactionId={transaction?._id}
            />
          )}
          {!income && selectedCategory && (
            <div className="category-memory-choice">
              <label>
                <input
                  type="checkbox"
                  checked={remember && Boolean(selectedCategory)}
                  disabled={!selectedCategory || categorySaving}
                  onChange={(event) => setRemember(event.target.checked)}
                  aria-describedby="category-memory-help"
                />
                Remember this category
              </label>
              <small id="category-memory-help">
                Apply to future expenses with the same description, ignoring case and spacing.
              </small>
            </div>
          )}
          {transaction?.categoryHistory?.length > 0 && (
            <details className="category-correction-history">
              <summary>Category correction history</summary>
              <ul>
                {[...transaction.categoryHistory]
                  .reverse()
                  .map((change, index) => (
                    <li key={index}>
                      {change.previousCategory} → {change.category}
                      {" · "}
                      {new Date(change.correctedAt).toLocaleDateString()}
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </fieldset>
        <div className="transaction-submit">
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={saving || categorySaving}
            aria-busy={saving}
            className="btn btn-primary"
            style={{ width: "100%", minHeight: 44, marginTop: 8 }}
          >
            {saving ? (
              <LoadingIndicator>Saving {type}…</LoadingIndicator>
            ) : transaction ? (
              "Save changes"
            ) : (
              `Save ${type}`
            )}
            {!saving && <ArrowRight size={15} />}
          </button>
        </div>
      </form>
    </dialog>
  )
}
