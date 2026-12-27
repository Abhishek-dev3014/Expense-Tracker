export function LoadingIndicator({ children = "Loading…", className = "" }) {
  return (
    <span className={`loading-indicator ${className}`}>
      <span className="loading-meter" aria-hidden="true"><i /><i /><i /></span>
      <span>{children}</span>
    </span>
  )
}

function SkeletonLine({ width = "65%", large = false }) {
  return <span className={`loading-skeleton loading-line${large ? " loading-line-large" : ""}`} style={{ width }} />
}

function SkeletonRows({ rows = 5 }) {
  return (
    <div className="loading-rows">
      {Array.from({ length: rows }, (_, index) => (
        <div className="loading-row" key={index}>
          <span className="loading-skeleton loading-avatar" />
          <span className="loading-row-description">
            <SkeletonLine width={index % 2 ? "52%" : "72%"} />
            <SkeletonLine width="38%" />
          </span>
          <span className="loading-skeleton loading-amount" />
        </div>
      ))}
    </div>
  )
}

function SkeletonChart() {
  return (
    <div className="loading-chart">
      <div className="loading-chart-grid" />
      <div className="loading-chart-bars">
        {[34, 52, 43, 70, 58, 88, 74, 95].map((height, index) => (
          <span className="loading-skeleton" key={index} style={{ height: `${height}%` }} />
        ))}
      </div>
    </div>
  )
}

/** Visual placeholders never stand in for actual balances or report values. */
export default function LoadingState({ label = "Loading your workspace…", variant = "dashboard", cards = 4, rows = 5 }) {
  const compact = variant === "table" || variant === "panel"
  return (
    <div className={`loading-state loading-state-${variant}`} role="status" aria-live="polite" aria-atomic="true">
      <div className="loading-state-caption">
        {!compact && <img className="finance-loader" src="/favicon.svg" alt="" width="44" height="44" />}
        <span className="loading-state-label">{compact ? <LoadingIndicator>{label}</LoadingIndicator> : label}</span>
        {!compact && <span className="loading-caption-track" aria-hidden="true" />}
      </div>
      {variant !== "launch" && <div className="loading-layout" aria-hidden="true">
        {compact ? <SkeletonRows rows={rows} /> : (
          <>
            <div className={`loading-card-grid loading-card-grid-${cards}`}>
              {Array.from({ length: cards }, (_, index) => (
                <div className="panel loading-card" key={index}>
                  <div className="loading-card-heading"><SkeletonLine width="52%" /><span className="loading-skeleton loading-avatar" /></div>
                  <SkeletonLine width="62%" large />
                  <SkeletonLine width="78%" />
                </div>
              ))}
            </div>
            {variant !== "cards" && (
              <div className="loading-columns">
                <div className="panel loading-detail">
                  <SkeletonLine width="38%" />
                  {variant === "chart" ? <SkeletonChart /> : <SkeletonRows rows={rows} />}
                </div>
                <div className="panel loading-detail"><SkeletonLine width="45%" /><SkeletonChart /></div>
              </div>
            )}
          </>
        )}
      </div>}
    </div>
  )
}
