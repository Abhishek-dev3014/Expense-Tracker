import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, Check, Coffee, Plane, Plus, RotateCcw, ShoppingBag, TrainFront } from "lucide-react"
import { formatCurrency } from "../../utils/finance"

const features = [
  {
    image: "receipt",
    title: "Expense tracking",
    description: "Log purchases, import statements, and sort expenses by category.",
    step: "Log an expense",
    tip: "Choose a purchase to see how it changes your monthly total.",
  },
  {
    image: "budget",
    title: "Smart budgets",
    description: "Set a monthly limit and see how much you have left to spend.",
    step: "Set a budget",
    tip: "Move the slider to see how your spending fits within a new limit.",
  },
  {
    image: "goal",
    title: "Savings goals",
    description: "Set a target for your next trip or big purchase and track every contribution.",
    step: "Grow your savings",
    tip: "Add money to a sample travel fund and watch the goal fill up.",
  },
]

const purchases = [
  { title: "Morning coffee", amount: 180, icon: Coffee },
  { title: "Metro ride", amount: 60, icon: TrainFront },
  { title: "Shopping", amount: 1250, icon: ShoppingBag },
]

function Preview({ step }) {
  const [selected, setSelected] = useState([])
  const [limit, setLimit] = useState(20000)
  const [saved, setSaved] = useState(7500)
  const total = 12000 + selected.reduce((sum, purchase) => sum + purchase.amount, 0)
  const target = 10000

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
              src={saved === target ? "/illustrations/goal.webp" : "/illustrations/rupee.webp"} />
            <div aria-live="polite">
              <strong className="tour-amount"><span key={saved}>{formatCurrency(saved)}</span></strong>
              <p>{saved === target ? "Goal reached!" : `${100 * saved / target}% of your ${formatCurrency(target)} goal`}</p>
            </div>
            <div className="tour-meter"><span style={{ width: `${100 * saved / target}%` }} /></div>
            <button className="welcome-btn" onClick={() => setSaved(saved === target ? 7500 : saved + 500)}>
              {saved === target ? <><RotateCcw /> Reset goal</> : <><Plus /> Add ₹500</>}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export default function FeatureTour() {
  const [step, setStep] = useState(0)
  const cards = useRef(null)

  useEffect(() => {
    if (!window.IntersectionObserver) return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add("in-view")
        observer.unobserve(entry.target)
      }
    }, { threshold: 0.12 })
    for (const card of cards.current.children) observer.observe(card)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <section className="welcome-features welcome-width" id="features" aria-labelledby="features-title">
        <h2 id="features-title">Everything you need to <span>stay on track.</span></h2>
        <div className="welcome-cards" ref={cards}>
          {features.map(({ image, title, description }, index) => (
            <a key={image} href="#how-it-works" className="welcome-card" onClick={() => setStep(index)}>
              <img src={`/illustrations/${image}.webp`} width="126" height="126" alt="" />
              <span className="welcome-card-arrow"><ArrowUpRight /></span>
              <h3>{title}</h3>
              <p>{description}</p>
              <span className="sr-only">Try {title.toLowerCase()}</span>
            </a>
          ))}
        </div>
      </section>
      <section className="welcome-tour welcome-width" id="how-it-works" aria-labelledby="tour-title">
        <div className="tour-copy">
          <h2 id="tour-title">How it works</h2>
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
        <Preview step={step} />
      </section>
    </>
  )
}
