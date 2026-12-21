import { useMemo } from "react"
import { CopyPlus, Plus } from "lucide-react"
import { frequentExpenses, repeatDraft } from "../../utils/repeatTransaction"

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", trailingZeroDisplay: "stripIfInteger",
})

export function FrequentExpenses({ transactions, onRepeat }) {
  const drafts = useMemo(() => frequentExpenses(transactions), [transactions])
  if (!drafts.length) return null
  return (
    <section className="frequent-expenses" aria-label="Frequent expenses">
      <div className="frequent-heading">
        <h3>Log again</h3>
        <span>Frequent in the last 30 days</span>
      </div>
      <div className="frequent-options">
        {drafts.map((draft) => (
          <button
            type="button"
            key={draft.title}
            onClick={() => onRepeat(draft)}
            aria-haspopup="dialog"
            aria-label={`Add ${draft.title} again, last amount ${currency.format(draft.amount)}`}
            title={draft.title}
          >
            <span>{draft.title}</span>
            <strong>{currency.format(draft.amount)}</strong>
            <Plus size={16} aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  )
}

export function RepeatButton({ transaction, onRepeat }) {
  const draft = repeatDraft(transaction)
  if (!draft) return null
  return (
    <button
      type="button"
      className="icon-button repeat-entry"
      onClick={() => onRepeat(draft)}
      aria-label={`Add ${draft.title} again`}
      aria-haspopup="dialog"
      title="Add again as a new entry"
    >
      <CopyPlus size={15} aria-hidden="true" />
      <span>Add again</span>
    </button>
  )
}
