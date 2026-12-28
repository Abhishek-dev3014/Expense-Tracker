import { useEffect, useRef, useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { ArrowRight, ArrowUpRight, CirclePlay, Menu, Plus, X } from "lucide-react"
import Brand from "../../components/ui/Brand"
import { useAuth } from "../../context/AuthContext"
import BalancePreview from "./BalancePreview"
import WhyFinTrack from "./WhyFinTrack"
import FeatureTour from "./FeatureTour"
import { initialSavings } from "./sampleFinance"

const questions = [
  ["Do I need to connect a bank account?", "No. Enter expenses and income yourself or import a CSV statement. FinTrack doesn’t need your bank login."],
  ["Can I track expenses without adding my income?", "Yes. Choose Expenses only on your overview to focus on daily spending, categories and monthly totals."],
  ["Can I change how an expense is categorised?", "Yes. Choose a category when you add or edit an expense. You can also ask FinTrack to remember your choice for similar purchases."],
  ["How do I track a savings goal?", "Set a target amount and a date, then record contributions as you save. FinTrack shows your progress without moving any money."],
]

const sections = [
  ["overview", "Overview"],
  ["why-fintrack", "Why FinTrack"],
  ["features", "Features"],
  ["how-it-works", "How it works"],
  ["faq", "FAQ"],
]

function Navigation({ signedIn }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState("overview")
  const [scrolled, setScrolled] = useState(false)
  const toggle = useRef(null)
  const header = useRef(null)

  useEffect(() => {
    const targets = sections.map(([id]) => document.getElementById(id))
    function updateSection() {
      setScrolled(window.scrollY > 16)
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      const active = targets.findLast(section => section.getBoundingClientRect().top <= window.innerHeight * .35)
      setCurrent(bottom ? "faq" : active?.id ?? "overview")
    }
    updateSection()
    window.addEventListener("scroll", updateSection, { passive: true })
    window.addEventListener("resize", updateSection)
    return () => {
      window.removeEventListener("scroll", updateSection)
      window.removeEventListener("resize", updateSection)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const mobile = window.matchMedia("(max-width: 900px)")
    const closeMenu = () => setOpen(false)
    const dismiss = (event) => {
      if (!header.current.contains(event.target)) setOpen(false)
    }
    const escape = (event) => {
      if (event.key === "Escape") {
        setOpen(false)
        toggle.current.focus()
      }
    }
    mobile.addEventListener("change", closeMenu)
    document.addEventListener("pointerdown", dismiss)
    document.addEventListener("focusin", dismiss)
    document.addEventListener("keydown", escape)
    return () => {
      mobile.removeEventListener("change", closeMenu)
      document.removeEventListener("pointerdown", dismiss)
      document.removeEventListener("focusin", dismiss)
      document.removeEventListener("keydown", escape)
    }
  }, [open])

  return (
    <header ref={header} className="welcome-header" data-solid={scrolled || open} onClick={(event) => {
      if (event.target.closest("a")) setOpen(false)
    }}>
      <div className="welcome-width welcome-bar">
        <Brand to="/" />
        <button
          className="welcome-toggle"
          ref={toggle}
          onClick={() => setOpen(!open)}
          aria-controls="welcome-nav"
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav className="welcome-menu" id="welcome-nav" data-open={open} aria-label="Main navigation">
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={current === id ? "location" : undefined}>{label}</a>
          ))}
          {!signedIn && <Link className="welcome-menu-start" to="/signup">Get started <ArrowRight size={17} /></Link>}
        </nav>
        <div className="welcome-account">
          {!signedIn && <Link to="/login">Sign in</Link>}
          <Link to={signedIn ? "/dashboard" : "/signup"} className="welcome-btn welcome-nav-btn">
            {signedIn ? "Dashboard" : "Get started"} <ArrowUpRight size={18} />
          </Link>
        </div>
      </div>
    </header>
  )
}

export default function Landing() {
  const { token } = useAuth()
  const [step, setStep] = useState(0)
  const openGoal = () => setStep(2)
  const [saved, setSaved] = useState(initialSavings)
  const [selected, setSelected] = useState([])
  const demo = { saved, setSaved, selected, setSelected }
  const location = useLocation()
  const start = token ? "/dashboard" : "/signup"

  useEffect(() => {
    // React Router mounts the target after initial fragment navigation.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [location])

  return (
    <div className="welcome">
      <a className="sr-only focus:not-sr-only" href="#overview">Skip to content</a>
      <Navigation signedIn={Boolean(token)} />
      <main id="overview">
        <section className="welcome-hero" aria-labelledby="hero-heading">
          <img className="finance-landscape" src="/illustrations/finance-hero.webp" alt="" width="1881" height="836" fetchPriority="high" />
          <div className="welcome-width hero-row">
            <div className="hero-copy">
              <h1 id="hero-heading">Your money,<br /><em>made simple.</em></h1>
              <p>Track expenses, set budgets, and save for what matters. No bank connection needed.</p>
              <div className="hero-actions">
                <Link className="welcome-btn" to={start}>
                  {token ? "Dashboard" : "Start tracking"} <ArrowRight />
                </Link>
                <a className="welcome-btn welcome-secondary" href="#how-it-works">
                  <CirclePlay /> Try the demo
                </a>
              </div>
            </div>
            <BalancePreview saved={saved} purchases={selected} onOpenGoal={openGoal} />
          </div>
        </section>
        <WhyFinTrack onOpenGoal={openGoal} />
        <FeatureTour step={step} setStep={setStep} demo={demo} />
        <section id="faq" className="welcome-faq welcome-width" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Frequently asked <em>questions</em></h2>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question} <Plus aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
      </main>
      <footer className="welcome-width welcome-footer">
        <Brand to="/" />
        <Link className="welcome-btn" to={start}>{token ? "Dashboard" : "Start tracking"} <ArrowRight /></Link>
      </footer>
    </div>
  )
}
