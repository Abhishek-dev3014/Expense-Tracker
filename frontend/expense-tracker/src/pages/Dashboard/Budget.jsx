import { useEffect, useState, useCallback } from "react"
import axios from "axios"
import { BASE_URL } from "../../utils/apiPaths"
import { useAuth } from "../../context/AuthContext"
import LoadingState, { LoadingIndicator } from "../../components/ui/LoadingState"
import {
  Wallet,
  TrendingDown,
  PlusCircle,
  AlertCircle,
  CheckCircle2,
  Info
} from "lucide-react"

const Budget = () => {
  const { token } = useAuth()
  const authToken = token || localStorage.getItem("token")

  const [monthlyLimit, setMonthlyLimit] = useState("")
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const fetchBudget = useCallback(async () => {
    setLoading(true)
    try {
      const res = await axios.get(`${BASE_URL}/api/budget`, {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      setData(res.data)
      setError("")
    } catch (err) {
      console.error(err)
      setError("Your budget could not load. Please try again.")
    } finally {
      setLoading(false)
    }
  }, [authToken])

  const saveBudget = async () => {
    if (!monthlyLimit || monthlyLimit <= 0 || saving) return
    setSaving(true)
    try {
      await axios.post(
        `${BASE_URL}/api/budget`,
        { monthlyLimit: Number(monthlyLimit) },
        { headers: { Authorization: `Bearer ${authToken}` } }
      )
      setMonthlyLimit("")
      await fetchBudget()
    } catch (err) {
      console.error(err)
      setError("Your budget could not be saved. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    fetchBudget()
  }, [fetchBudget])

  const percentage =
    data?.budget && data?.budget.monthlyLimit
      ? (data.used / data.budget.monthlyLimit) * 100
      : 0

  const getStatusColor = () => {
    if (percentage > 90) return "bg-rose-500"
    if (percentage > 70) return "bg-amber-500"
    return "bg-emerald-500"
  }

  const getStatusText = () => {
    if (percentage > 100) return "Over Budget"
    if (percentage > 90) return "Critical Limit"
    if (percentage > 70) return "Approaching Limit"
    return "Safe Zone"
  }

  const getStatusIcon = () => {
    if (percentage > 90) return <AlertCircle className="text-rose-700" size={18} />
    if (percentage > 70) return <Info className="text-amber-700" size={18} />
    return <CheckCircle2 className="text-emerald-800" size={18} />
  }

  if (loading && !data) return <LoadingState variant="chart" cards={3} label="Loading your monthly budget…" />
  if (error && !data) return <div className="panel empty-state" role="alert"><p>{error}</p><button className="btn" onClick={fetchBudget}>Try again</button></div>

  return (
    <div className="feature-page max-w-7xl mx-auto space-y-6 animate-in fade-in duration-700">
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8">

        {/* Left Column: Metrics & Progress */}
        <div className="contents lg:block lg:col-span-8 lg:space-y-8">

          {/* Main Budget Card */}
          {data?.budget ? (
            <div className="p-5 sm:p-8 rounded-xl bg-white backdrop-blur-xl border border-stone-200 relative overflow-hidden group">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <div className="flex items-center gap-3">
                  <img className="feature-art feature-art-small" src="/illustrations/budgets.webp" alt="" />
                  <h3 className="text-xl font-bold text-stone-800">Monthly budget</h3>
                </div>
                <div className="flex items-center gap-2">
                  {getStatusIcon()}
                  <span className={`text-sm font-semibold ${percentage > 90 ? 'text-rose-700' : percentage > 70 ? 'text-amber-700' : 'text-emerald-800'}`}>
                    {getStatusText()}
                  </span>
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <div className="flex justify-between items-end mb-3">
                    <span className="text-sm text-stone-600 font-medium">Budget used</span>
                    <span className="text-2xl font-bold text-stone-800 tabular-nums">{percentage.toFixed(1)}%</span>
                  </div>
                  <div className="w-full bg-stone-100 rounded-full h-3 overflow-hidden" role="progressbar" aria-label="Budget used" aria-valuenow={Math.min(percentage, 100)} aria-valuetext={`${percentage.toFixed(1)}%`}>
                    <div
                      className={`${getStatusColor()} progress-fill`}
                      style={{ width: `${Math.min(percentage, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3 pt-4 border-t border-stone-200 [&>div]:flex [&>div]:items-center [&>div]:justify-between sm:[&>div]:block">
                  <div>
                    <p className="text-xs text-stone-500 uppercase font-bold tracking-wide mb-1">Limit</p>
                    <p className="text-xl font-bold text-stone-800 tabular-nums">₹{data.budget.monthlyLimit.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-xs text-stone-500 uppercase font-bold tracking-wide mb-1">Used</p>
                    <p className="text-xl font-bold text-emerald-800 tabular-nums">₹{data.used.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-xs text-stone-500 uppercase font-bold tracking-wide mb-1">Remaining</p>
                    <p className={`text-xl font-bold tabular-nums ${data.remaining < 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                      ₹{data.remaining.toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 sm:p-12 rounded-xl bg-white backdrop-blur-xl border border-stone-200 border-dashed flex flex-col items-center justify-center text-center">
              <img className="feature-art" src="/illustrations/budgets.webp" alt="" />
              <h3 className="text-xl font-bold text-stone-800 mb-2">No active budget set</h3>
              <p className="text-stone-600 max-w-sm">Choose a limit for this month to start tracking your spending.</p>
            </div>
          )}

          {/* Tips Section */}
          <div className="order-last grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-4">
              <div className="p-2 bg-emerald-50 rounded-xl">
                <TrendingDown className="text-emerald-800" size={20} />
              </div>
              <div>
                <h4 className="text-stone-800 font-semibold mb-1">Savings Tip</h4>
                <p className="text-xs text-stone-600 leading-relaxed">Consider setting your budget 20% lower than your target to build emergency funds faster.</p>
              </div>
            </div>
            <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-4">
              <div className="p-2 bg-emerald-50 rounded-xl">
                <Wallet className="text-emerald-800" size={20} />
              </div>
              <div>
                <h4 className="text-stone-800 font-semibold mb-1">Spending Habit</h4>
                <p className="text-xs text-stone-600 leading-relaxed">Wait 24 hours before any non-essential purchase to reduce impulsive expenditure.</p>
              </div>
            </div>
          </div>

        </div>

        {/* Right Column: Settings */}
        <div className="lg:col-span-4 lg:sticky lg:top-8 h-fit">
          <div className="p-5 sm:p-8 rounded-xl bg-white border border-stone-200 shadow-sm relative overflow-hidden">
            <div className="flex items-center gap-2 mb-6">
              <PlusCircle className="text-emerald-800" size={20} />
              <h3 className="text-lg font-semibold text-stone-800">Adjust budget</h3>
            </div>

            <p className="text-sm text-stone-600 mb-8 leading-relaxed">
              Set your monthly limit to see how much you have left to spend.
            </p>

            <div className="space-y-6">
              <div>
                <label htmlFor="monthly-limit" className="text-sm text-stone-600 font-semibold block mb-2">Monthly limit (₹)</label>
                <div className="relative">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-500">
                    <IndianRupee size={16} />
                  </div>
                  <input
                    id="monthly-limit"
                    type="number"
                    value={monthlyLimit}
                    disabled={saving}
                    onChange={(e) => setMonthlyLimit(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full pl-10 pr-4 py-4 bg-white border border-stone-200 rounded-lg text-stone-800 focus:outline-none focus:border-emerald-200 transition-all font-semibold"
                  />
                </div>
              </div>

              <button
                onClick={saveBudget}
                disabled={!monthlyLimit || monthlyLimit <= 0 || saving}
                aria-busy={saving}
                className="btn btn-primary w-full justify-center"
              >
                {saving ? <LoadingIndicator>Saving budget…</LoadingIndicator> : "Set new budget"}
              </button>
            </div>

            <div className="mt-8 pt-8 border-t border-stone-200">
              <div className="p-4 rounded-lg bg-white border border-stone-200">
                <div className="flex items-center gap-2 text-xs text-stone-600">
                  <Info size={14} className="text-emerald-800" />
                  <span>Updates affect the current month</span>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}

// Stub for IndianRupee if not available (though it is in Lucide)
const IndianRupee = ({size}) => <span className="font-bold" style={{fontSize: size}}>₹</span>

export default Budget
