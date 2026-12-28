import { Outlet, Navigate, useLocation } from "react-router-dom"
import { useState, useEffect, useRef, Suspense } from "react"
import { Plus, ArrowDownLeft, CalendarDays } from "lucide-react"
import Sidebar from "../../components/dashboard/Sidebar"
import LoadingState from "../../components/ui/LoadingState"
import Topbar from "../../components/dashboard/Topbar"
import AddIncomeModal from "../../components/dashboard/AddIncomeModal"
import AddExpenseModal from "../../components/dashboard/AddExpenseModal"
import QuickAddDialog from "../../components/dashboard/QuickAddDialog"
import TutorialOverlay from "../../components/dashboard/TutorialOverlay"
import { BASE_URL } from "../../utils/apiPaths"
import { transactionNotice } from "../../utils/transactionNotice"
import { useAuth } from "../../context/AuthContext"
import axios from "axios"
import toast, { Toaster } from "react-hot-toast"

const pages = {
  "": ["Overview", "Here’s how your finances are looking this month."],
  transactions: [
    "Transactions",
    "Every income and expense, neatly in one place.",
  ],
  analytics: [
    "Analytics",
    "Your spending, your habits, and a plan for what’s next.",
  ],
  budget: ["Budgets", "Give your spending a plan and keep the month on track."],
  insights: [
    "Insights",
    "A closer look at your spending habits and opportunities to save.",
  ],
  reports: ["Reports", "Review and export a clear picture of your finances."],
  recurring: [
    "Recurring payments",
    "Stay on top of subscriptions, bills, and regular income.",
  ],
  goals: [
    "Savings goals",
    "Make steady progress toward the things that matter.",
  ],
  achievements: [
    "Achievements",
    "The good habits you are building, one day at a time.",
  ],
  debts: ["Shared expenses", "Keep shared costs and balances easy to follow."],
  "category-rules": ["Category memory", "Your choices, remembered for future expenses."],
}

function readOverviewPreference(key) {
  try {
    return key && localStorage.getItem(key) === "expenses"
  } catch {
    return false
  }
}

export default function DashboardLayout() {
  const [entry, setEntry] = useState(null)
  const addExpense = () => setEntry({ type: "expense" })
  const repeat = (draft) => setEntry({ type: draft.type, draft })
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [contentRevision, setContentRevision] = useState(0)
  const { token, user, completeTutorial } = useAuth()
  const [overviewPreference, setOverviewPreference] = useState(null)
  const preferenceKey = user?._id ? `overview_view_${user._id}` : null
  const expensesOnly =
    overviewPreference?.key === preferenceKey
      ? overviewPreference.expensesOnly
      : readOverviewPreference(preferenceKey)
  const changeOverview = (value) => {
    setOverviewPreference({ key: preferenceKey, expensesOnly: value })
    try {
      if (preferenceKey)
        localStorage.setItem(preferenceKey, value ? "expenses" : "full")
    } catch {
      // The view still works when browser storage is unavailable.
    }
  }
  const location = useLocation()
  const mobileNav = useRef(null)
  const authToken = token || localStorage.getItem("token")
  const tutorialOpen = user && !user.hasSeenTutorial && !localStorage.getItem(`tutorial_seen_${user._id}`)
  const section = location.pathname.split("/")[2] || ""
  const [title, subtitle] = pages[section] || pages[""]
  // Overview, transactions and analytics refresh their own data. Goals are independent
  // of transaction sync and must keep any open form, loading or retry state.
  const refreshOnTransaction = ["budget", "reports", "recurring", "debts", "achievements", "category-rules"].includes(section)
  const viewKey = refreshOnTransaction ? contentRevision : !section && Boolean(expensesOnly)

  useEffect(() => {
    if (entry || sidebarOpen || tutorialOpen) return
    function openQuickAdd(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k" ||
          event.altKey || event.shiftKey || event.defaultPrevented || event.repeat ||
          event.target.closest("input, textarea, select, [contenteditable]") ||
          document.querySelector('dialog[open], [role="dialog"]')) return
      event.preventDefault()
      setEntry({ type: "quick" })
    }
    document.addEventListener("keydown", openQuickAdd)
    return () => document.removeEventListener("keydown", openQuickAdd)
  }, [entry, sidebarOpen, tutorialOpen])

  useEffect(() => {
    const refresh = () => setContentRevision((value) => value + 1)
    window.addEventListener("transactions-updated", refresh)
    return () => window.removeEventListener("transactions-updated", refresh)
  }, [])

  useEffect(() => {
    if (!sidebarOpen) return
    const previousFocus = document.activeElement
    const focusable = () => [
      ...mobileNav.current.querySelectorAll("button, a[href]"),
    ]
    focusable()[0]?.focus()
    const keydown = (event) => {
      if (event.key === "Escape") setSidebarOpen(false)
      if (event.key === "Tab") {
        const items = focusable()
        const first = items[0],
          last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    const oldOverflow = document.body.style.overflow
    const desktop = window.matchMedia("(min-width: 1024px)")
    const closeOnDesktop = (event) => {
      if (event.matches) setSidebarOpen(false)
    }
    document.body.style.overflow = "hidden"
    document.addEventListener("keydown", keydown)
    desktop.addEventListener("change", closeOnDesktop)
    return () => {
      document.removeEventListener("keydown", keydown)
      desktop.removeEventListener("change", closeOnDesktop)
      document.body.style.overflow = oldOverflow
      previousFocus?.focus()
    }
  }, [sidebarOpen])

  useEffect(() => {
    if (!authToken) return
    const headers = { Authorization: `Bearer ${authToken}` }
    const sync = async () => {
      try {
        await axios.post(`${BASE_URL}/api/recurring/process`, {}, { headers })
      } catch (err) {
        console.error("Recurring payments:", err)
      } finally {
        window.dispatchEvent(new Event("transactions-updated"))
      }
      try {
        await axios.post(
          `${BASE_URL}/api/gamification/check-streak`,
          {},
          { headers },
        )
        await axios.post(
          `${BASE_URL}/api/gamification/sync-badges`,
          {},
          { headers },
        )
      } catch (err) {
        console.error("Progress sync:", err)
      }
    }
    sync()
  }, [authToken])

  if (!authToken) return <Navigate to="/login" replace />
  const saveTransaction = async (type, data) => {
    const response = await fetch(`${BASE_URL}/api/${type}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(data),
    })
    const saved = await response.json().catch(() => ({}))
    if (!response.ok)
      throw new Error(saved.message || `Could not save your ${type}. Please try again.`)
    setEntry(null)
    const notice = transactionNotice(saved, type)
    if (notice.kind === "success") toast.success(notice.message)
    else toast(notice.message, { duration: 8000 })
    window.dispatchEvent(new Event("transactions-updated"))
  }
  return (
    <div className="dashboard-root">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-4"
      >
        Skip to content
      </a>
      <div className="sidebar-container sidebar-desktop">
        <Sidebar />
      </div>
      {sidebarOpen && (
        <>
          <button
            className="sidebar-overlay"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          />
          <div
            ref={mobileNav}
            className="sidebar-container sidebar-mobile"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
          >
            <Sidebar mobile onClose={() => setSidebarOpen(false)} />
          </div>
        </>
      )}
      <div className="main-content" inert={sidebarOpen ? true : undefined}>
        <Topbar title={title} onOpenSidebar={() => setSidebarOpen(true)}
          onQuickAdd={() => setEntry({ type: "quick" })} />
        <main className={`main-scroller${!section || section === "transactions" ? " tracking-workspace" : ""}${section === "analytics" || section === "insights" ? " analytics-workspace" : ""}`} id="main-content">
          <div className="page-header">
            <div>
              {section !== "analytics" && section !== "insights" && <div className="page-kicker">
                {!section
                  ? `WELCOME BACK${user?.name ? `, ${user.name.split(" ")[0].toUpperCase()}` : ""}`
                  : "YOUR PERSONAL FINANCE SPACE"}
              </div>}
              <h1>{!section ? "Your money, at a glance." : title}</h1>
              <p>
                {!section && expensesOnly
                  ? "Keep track of your spending. No income entry needed."
                  : subtitle}
              </p>
            </div>
            <div className="page-actions">
              {section !== "analytics" && section !== "insights" && (section || !expensesOnly) && (
                <button onClick={() => setEntry({ type: "income" })} className="btn">
                  <ArrowDownLeft size={15} />
                  Add income
                </button>
              )}
              <button
                onClick={addExpense}
                className="btn btn-primary"
              >
                <Plus size={15} />
                Add expense
              </button>
            </div>
          </div>
          {!section && (
            <div className="overview-view-control">
              <div
                className="view-switcher"
                role="group"
                aria-label="Overview view"
              >
                <button
                  type="button"
                  aria-pressed={!expensesOnly}
                  onClick={() => changeOverview(false)}
                >
                  Full overview
                </button>
                <button
                  type="button"
                  aria-pressed={Boolean(expensesOnly)}
                  onClick={() => changeOverview(true)}
                >
                  Expenses only
                </button>
              </div>
              <span className="period-label">
                <CalendarDays size={14} />
                {new Date().toLocaleDateString("en-IN", {
                  month: "long",
                  year: "numeric",
                })}
              </span>
            </div>
          )}
          <div
            key={`${location.pathname}:${viewKey}`}
            className="page-enter"
          >
            <Suspense
              fallback={
                <LoadingState
                  label={`Loading ${title.toLowerCase()}…`}
                  variant={!section ? "overview" : section === "transactions" ? "table" : "dashboard"}
                  cards={!section && expensesOnly ? 3 : 4}
                />
              }
            >
              <Outlet context={{ expensesOnly: Boolean(expensesOnly), onAddExpense: addExpense, onRepeat: repeat }} />
            </Suspense>
          </div>
        </main>
      </div>
      <Toaster position="bottom-center" toastOptions={{ duration: 3500 }} />
      {entry?.type === "income" && (
        <AddIncomeModal
          draft={entry.draft}
          onClose={() => setEntry(null)}
          onSubmit={(data) => saveTransaction("income", data)}
        />
      )}
      {entry?.type === "expense" && (
        <AddExpenseModal
          draft={entry.draft}
          onClose={() => setEntry(null)}
          onSubmit={(data) => saveTransaction("expense", data)}
        />
      )}
      {entry?.type === "quick" && (
        <QuickAddDialog
          token={authToken}
          onClose={() => setEntry(null)}
          onSaved={(count) => {
            setEntry(null)
            toast.success(`${count} expense${count === 1 ? "" : "s"} added`)
            window.dispatchEvent(new Event("transactions-updated"))
          }}
        />
      )}
      {tutorialOpen && <TutorialOverlay onComplete={completeTutorial} />}
    </div>
  )
}
