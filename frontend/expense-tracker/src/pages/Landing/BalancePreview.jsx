import { useId, useMemo, useState } from "react"
import { ArrowDownLeft, ArrowUpRight, ChevronDown, TrendingDown, TrendingUp } from "lucide-react"
import { formatCurrency } from "../../utils/finance"
import { percentOfGoal, samplePeriod, savingsTarget } from "./sampleFinance"
import TravelScene from "./TravelScene"

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" })

function chartGeometry(values) {
  const last = values.length - 1
  const low = Math.min(...values)
  const high = Math.max(...values)
  const today = new Date()
  const points = values.map((value, index) => {
    const date = new Date(today)
    date.setDate(date.getDate() - last + index)
    return {
      x: index / last * 360,
      y: 91 - (value - low) / (high - low) * 81,
      date: dateFormat.format(date),
      amount: formatCurrency(value),
    }
  })
  const line = points.map(({ x, y }, i) => {
    if (!i) return `M0 ${y}`
    const prev = points[i - 1]
    // Match neighbouring slopes so consecutive gains form a continuous curve.
    const dx = (x - prev.x) / 3
    const start = prev.y + (y - (points[i - 2]?.y ?? prev.y)) / 6
    const end = y - ((points[i + 1]?.y ?? y) - prev.y) / 6
    return `C${prev.x + dx} ${start} ${x - dx} ${end} ${x} ${y}`
  }).join(" ")
  return { points, line, last }
}

function BalanceChart({ values }) {
  const fillId = useId()
  const [selected, setSelected] = useState(null)
  const { points, line, last } = useMemo(() => chartGeometry(values), [values])
  const active = points[selected ?? last]

  return (
    <div className="balance-chart">
      <div className="balance-plot" onPointerLeave={event => { if (event.pointerType === "mouse") setSelected(null) }}>
        <svg viewBox="0 0 360 106" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".24" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <path d="M0 12H360 M0 42H360 M0 72H360 M0 102H360" stroke="#dce7e3" strokeDasharray="3 4" />
          <g className="balance-line">
            <path d={`${line} L360 106H0Z`} fill={`url(#${fillId})`} />
            <path d={line} stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </g>
          {selected !== null && <path d={`M${active.x} ${active.y}V106`} stroke="currentColor" strokeDasharray="3 3" />}
          <circle cx={active.x} cy={active.y} r="10" fill="currentColor" opacity=".14" />
          <circle cx={active.x} cy={active.y} r="5" fill="currentColor" stroke="white" strokeWidth="2" />
        </svg>
        {selected !== null && (
          <span className="balance-tooltip" style={{ "--position": `${selected / last * 100}%`, bottom: `${100 - active.y / 106 * 100}%` }}>
            {active.date} · {active.amount}
          </span>
        )}
        <input type="range" min="0" max={last} value={selected ?? last}
          aria-label="Explore sample daily balances" aria-valuetext={`${active.date}, ${active.amount}`}
          onChange={event => setSelected(Number(event.target.value))}
          onPointerMove={event => {
            if (event.pointerType !== "mouse") return
            const { left, width } = event.currentTarget.getBoundingClientRect()
            setSelected(Math.min(last, Math.max(0, Math.round((event.clientX - left) / width * last))))
          }}
          onFocus={() => setSelected(current => current ?? last)}
          onBlur={() => setSelected(null)}
          onKeyDown={event => { if (event.key === "Escape") setSelected(null) }}
        />
      </div>
      <div className="balance-dates" aria-hidden="true">
        {[0, .25, .5, .75, 1].map(t => <span key={t}>{points[Math.round(t * last)].date}</span>)}
      </div>
    </div>
  )
}

export default function BalancePreview({ saved, purchases, onOpenGoal }) {
  const [days, setDays] = useState(30)
  const { values, expenses, balance, income, growth } = samplePeriod(days, purchases)
  const Trend = growth < 0 ? TrendingDown : TrendingUp
  const progress = percentOfGoal(saved)

  return (
    <section className="balance-scene" aria-label="Interactive preview with sample data">
      <div className="balance-card">
        <div className="balance-heading">
          <span>Sample balance</span>
          <label>
            <select value={days} aria-label="Sample balance period" onChange={event => setDays(Number(event.target.value))}>
              <option value="30">Last 30 days</option>
              <option value="7">Last 7 days</option>
            </select>
            <ChevronDown aria-hidden="true" />
          </label>
        </div>
        <div className="balance-value" aria-live="polite">
          <strong>{formatCurrency(balance)}</strong>
          <span data-down={growth < 0}><Trend aria-hidden="true" /> {growth > 0 ? "+" : ""}{growth.toFixed(1)}%</span>
        </div>
        <BalanceChart key={days} values={values} />
        <dl className="balance-summary">
          <div>
            <dt><ArrowDownLeft aria-hidden="true" />Income</dt>
            <dd>{formatCurrency(income)}</dd>
          </div>
          <div>
            <dt><ArrowUpRight aria-hidden="true" />Expenses</dt>
            <dd>{formatCurrency(expenses)}</dd>
          </div>
        </dl>
      </div>
      <a href="#how-it-works" className="travel-preview" onClick={onOpenGoal}>
        <TravelScene saved={saved} compact />
        <div className="travel-summary">
          <strong>Travel fund <span>{progress}%</span></strong>
          <div className="tour-meter"><span style={{ width: `${progress}%` }} /></div>
          <small>
            <b>{formatCurrency(saved)}</b> of {formatCurrency(savingsTarget)}
            <ArrowUpRight aria-hidden="true" />
          </small>
        </div>
        <span className="sr-only">Try the savings goal demo</span>
      </a>
    </section>
  )
}
