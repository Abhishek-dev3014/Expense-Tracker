import { Menu, ChevronRight, CalendarDays, Sparkles } from "lucide-react"
import { useAuth } from "../../context/AuthContext"
export default function Topbar({ title, onOpenSidebar, onQuickAdd }) {
  const { user } = useAuth()
  return (
    <header className="topbar">
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenSidebar}
          className="icon-button menu-button"
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        <div className="breadcrumb">
          <span>Personal workspace</span>
          <ChevronRight size={12} />
          <strong>{title}</strong>
        </div>
      </div>
      <div className="topbar-end">
        <button
          className="quick-trigger"
          onClick={onQuickAdd}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+k Meta+k"
        >
          <Sparkles size={16} aria-hidden="true" />
          Quick add
          <kbd aria-hidden="true">{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
        </button>
        <span className="topbar-date">
          <CalendarDays size={14} />
          {new Date().toLocaleDateString("en-IN", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </span>
        <div className="avatar" title={user?.name || "Your account"}>
          {(user?.name || "You")
            .split(" ")
            .map((x) => x[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()}
        </div>
      </div>
    </header>
  )
}
