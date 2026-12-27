import { useState } from "react"
import { ArrowUpRight, Check, Coffee, Plane, Plus, RotateCcw, ShoppingBag, TrainFront } from "lucide-react"
import { formatCurrency } from "../../utils/finance"
import { initialSavings, samplePeriod, savingsTarget } from "./sampleFinance"

const features = [
  {
    image: "expenses",
    title: "Expense tracking",
    description: "Log a purchase or import a CSV and see where your money goes.",
    step: "Log an expense",
    tip: "Choose a purchase to update your spending and the sample balance above.",
  },
  {
    image: "budgets",
    title: "Smart budgets",
    description: "Set a monthly limit and see how much you have left to spend.",
    step: "Set a budget",
    tip: "Move the slider to see how your spending fits within a new limit.",
  },
  {
    image: "savings",
    title: "Savings goals",
    description: "Plan for a trip or a big purchase and track every contribution.",
    step: "Grow your savings",
    tip: "Add money to a sample travel fund and watch the goal fill up.",
  },
]

const purchases = [
  { title: "Morning coffee", amount: 180, icon: Coffee },
  { title: "Metro ride", amount: 60, icon: TrainFront },
  { title: "Shopping", amount: 1250, icon: ShoppingBag },
]

function Preview({ step, demo }) {
  const { saved, setSaved, selected, setSelected } = demo
  const [limit, setLimit] = useState(20000)
  const { expenses: total } = samplePeriod(30, selected)

  function togglePurchase(purchase) {
    setSelected((current) => current.includes(purchase)
      ? current.filter((item) => item !== purchase)
      : [...current, purchase])
  }

  return (
    <div className="tour-stage" data-step={step}>
      <div className="tour-preview" key={step}>
        {step === 0 && (
          <>
            <h3>Spent this month</h3>
            <strong className="tour-amount" aria-live="polite">
              <span key={total}>{formatCurrency(total)}</span>
            </strong>
            {purchases.map((purchase) => {
              const Icon = purchase.icon
              const active = selected.includes(purchase)
              return (
                <button className="tour-purchase" key={purchase.title} aria-pressed={active} onClick={() => togglePurchase(purchase)}>
                  <Icon /> {purchase.title} <strong>{formatCurrency(purchase.amount)}</strong>
                  {active ? <Check /> : <Plus />}
                </button>
              )
            })}
          </>
        )}
        {step === 1 && (
          <>
            <h3>Monthly budget</h3>
            <div aria-live="polite">
              <strong className="tour-amount">{formatCurrency(limit - total)} left</strong>
              <p>{formatCurrency(total)} spent of {formatCurrency(limit)}</p>
            </div>
            <div className="tour-meter"><span style={{ width: `${100 * total / limit}%` }} /></div>
            <label htmlFor="preview-limit">Adjust your limit <strong>{formatCurrency(limit)}</strong></label>
            <input id="preview-limit" type="range" min="14000" max="40000" step="500" value={limit}
              aria-valuetext={formatCurrency(limit)} onChange={(event) => setLimit(Number(event.target.value))} />
          </>
        )}
        {step === 2 && (
          <>
            <h3><Plane /> Travel fund</h3>
            <img className="tour-reward" key={saved} alt=""
              src="/illustrations/savings.webp" />
            <div aria-live="polite">
              <strong className="tour-amount"><span key={saved}>{formatCurrency(saved)}</span></strong>
              <p>{saved === savingsTarget ? "Goal reached!" : `${100 * saved / savingsTarget}% of your ${formatCurrency(savingsTarget)} goal`}</p>
            </div>
            <div className="tour-meter"><span style={{ width: `${100 * saved / savingsTarget}%` }} /></div>
            <button className="welcome-btn" onClick={() => setSaved(saved === savingsTarget ? initialSavings : saved + 500)}>
              {saved === savingsTarget ? <><RotateCcw /> Reset goal</> : <><Plus /> Add ₹500</>}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export default function FeatureTour({ step, setStep, demo }) {
  return (
    <>
      <section className="welcome-features welcome-width" id="features" aria-labelledby="features-title">
        <h2 id="features-title">Everything you need to <em>stay on track.</em></h2>
        <div className="welcome-cards">
          {features.map(({ image, title, description }, index) => (
            <a key={image} href="#how-it-works" className="welcome-card" onClick={() => setStep(index)}>
              <span className="welcome-card-arrow"><ArrowUpRight /></span>
              <h3>{title}</h3>
              <p>{description}</p>
              <img src={`/illustrations/${image}.webp`} width="960" height="480" alt="" loading="lazy" />
              <span className="sr-only">Try {title.toLowerCase()}</span>
            </a>
          ))}
        </div>
      </section>
      <section className="welcome-tour welcome-width" id="how-it-works" aria-labelledby="tour-title">
        <div className="tour-copy">
          <h2 id="tour-title">How it <em>works</em></h2>
          <p>Try FinTrack with sample data. Nothing here is saved.</p>
          <div className="tour-steps" role="group" aria-label="Feature previews">
            {features.map((feature, index) => (
              <button key={feature.image} aria-pressed={index === step} onClick={() => setStep(index)}>
                <span>{index + 1}</span> {feature.step}
              </button>
            ))}
          </div>
          <p className="tour-tip" aria-live="polite">{features[step].tip}</p>
        </div>
        <Preview step={step} demo={demo} />
      </section>
    </>
  )
}
