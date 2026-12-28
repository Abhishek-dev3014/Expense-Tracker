import { useId, useState } from "react"
import { ChartPie, Minus, Plus, Target, Wallet } from "lucide-react"
import { formatCurrency } from "../../utils/finance"
import { coffeePrice, percentOfGoal, savingsTarget } from "./sampleFinance"

const maxCups = 30

function CoffeeExample({ onOpenGoal }) {
  const [count, setCount] = useState(20)
  const monthlyCost = count * coffeePrice
  const cupId = useId()

  return (
    <figure className="coffee-example" aria-label="Example of a recurring expense">
      <div className="coffee-controls">
        <h3>Coffees per month</h3>
        <div role="group" aria-label="Adjust monthly coffees">
          <button type="button" aria-label="One fewer coffee" disabled={count === 0} onClick={() => setCount(count - 1)}>
            <Minus aria-hidden="true" />
          </button>
          <strong>{count}</strong>
          <button type="button" aria-label="One more coffee" disabled={count === maxCups} onClick={() => setCount(count + 1)}>
            <Plus aria-hidden="true" />
          </button>
        </div>
      </div>
      <svg className="coffee-grid" viewBox="0 0 440 138" aria-hidden="true">
        <defs>
          <g id={cupId}>
            <path fill="#dcc6aa" d="M9 33h22l7 5c2 2-3 3-10 3H16Z" />
            <path fill="#fff9ec" stroke="#cda884" d="M9 10h25l-3 27q-10 3-19 0Z" />
            <path fill="#ffe1bb" d="M28 10h6l-3 27-5 1Z" />
            <path fill="#177761" d="M8 15q14 2 27 0l-2 15q-12 3-23 0Z" />
            <path fill="#095344" d="M28 16l7-1-2 15-7 1Z" />
            <path fill="#ffdda3" d="M21 27c-12-7-2-10 0-6 3-4 12-1 0 6Z" />
            <path fill="#533429" d="M6 8h31v4H6Z" />
            <path fill="#80543c" d="m8 8 2-4h23l2 4Z" />
          </g>
        </defs>
        {Array.from({ length: maxCups }, (_, i) => (
          <use key={i} href={`#${cupId}`} x={i % 10 * 44} y={Math.floor(i / 10) * 46} data-filled={i < count} />
        ))}
      </svg>
      <figcaption aria-live="polite" aria-atomic="true">
        <div className="coffee-total">
          <span>{count} × {formatCurrency(coffeePrice)}</span>
          <span><strong>{formatCurrency(monthlyCost)}</strong> a month</span>
        </div>
        <p>
          That’s {percentOfGoal(monthlyCost)}% of the{" "}
          <a href="#how-it-works" onClick={onOpenGoal}>{formatCurrency(savingsTarget)} travel goal</a>.
        </p>
      </figcaption>
    </figure>
  )
}

export default function WhyFinTrack({ onOpenGoal }) {
  return (
    <section id="why-fintrack" className="welcome-why welcome-width" aria-labelledby="why-heading">
      <div>
        <h2 id="why-heading">Why track your <em>expenses?</em></h2>
        <p>Rent is easy to remember. The coffees, cab rides and quick lunches in between are harder to add up.</p>
        <ul>
          <li>
            <ChartPie aria-hidden="true" />
            <p><strong>Spot patterns.</strong> FinTrack groups purchases by category so you can see where your money goes.</p>
          </li>
          <li>
            <Wallet aria-hidden="true" />
            <p><strong>Plan your next purchase.</strong> Check what’s left in your monthly budget before you spend.</p>
          </li>
          <li>
            <Target aria-hidden="true" />
            <p><strong>Make room for a goal.</strong> Decide what to set aside for a trip and track each contribution without linking your bank.</p>
          </li>
        </ul>
      </div>
      <CoffeeExample onOpenGoal={onOpenGoal} />
    </section>
  )
}
