import { useEffect, useRef, useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { ArrowRight, ArrowUpRight, Menu, Play, Plus, Sparkles, X } from "lucide-react"
import Brand from "../../components/ui/Brand"
import { useAuth } from "../../context/AuthContext"
import WalletIllustration from "./WalletIllustration"
import FeatureTour from "./FeatureTour"

const questions = [
  ["Do I need to connect a bank account?", "No. Enter expenses and income yourself or import a CSV statement. FinTrack doesn’t need your bank login."],
  ["Can I track expenses without adding my income?", "Yes. Choose Expenses only on your overview to focus on daily spending, categories and monthly totals."],
  ["Can I change how an expense is categorised?", "Yes. Choose a category when you add or edit an expense. You can also ask FinTrack to remember your choice for similar purchases."],
  ["How do I track a savings goal?", "Set a target amount and a date, then record contributions as you save. FinTrack shows your progress without moving any money."],
]

function Navigation({ signedIn }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef(null)
  const header = useRef(null)

  useEffect(() => {
    if (!open) return
    const dismiss = (event) => {
      if (!header.current.contains(event.target)) setOpen(false)
    }
    const escape = (event) => {
      if (event.key === "Escape") {
        setOpen(false)
        toggle.current.focus()
      }
    }
    document.addEventListener("pointerdown", dismiss)
    document.addEventListener("focusin", dismiss)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("pointerdown", dismiss)
      document.removeEventListener("focusin", dismiss)
      document.removeEventListener("keydown", escape)
    }
  }, [open])

  return (
    <header ref={header} className="welcome-header" onClick={(event) => {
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
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <a href="#faq">FAQ</a>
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
          <div className="welcome-width hero-row">
            <div className="hero-copy">
              <span className="hero-kicker"><Sparkles size={16} strokeWidth={2.2} /> Smart expense tracking</span>
              <h1 id="hero-heading">
                Your money,<br />
                <span>made <span className="hero-emphasis">simple<svg viewBox="0 0 264 24" fill="none" aria-hidden="true">
                  <path d="M3 17C60 3 166-2 258 11c5 1 6 6 0 6C170 10 84 11 6 23c-6 1-7-4-3-6Z" fill="currentColor" />
                </svg></span>.</span>
              </h1>
              <p>Track expenses, plan your budget, and reach your savings goals. All in one place.</p>
              <div className="hero-actions">
                <Link className="welcome-btn" to={start}>
                  {token ? "Dashboard" : "Start tracking"} <ArrowRight />
                </Link>
                <a className="welcome-btn welcome-secondary" href="#how-it-works">
                  <Play fill="currentColor" /> Try the demo
                </a>
              </div>
            </div>
            <WalletIllustration />
          </div>
        </section>
        <FeatureTour />
        <section id="faq" className="welcome-faq welcome-width" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Frequently asked questions</h2>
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
