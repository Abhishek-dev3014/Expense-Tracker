import { useState } from "react"
import RupeeLoader from "./RupeeLoader"

/** Keep the original button size and accessible name during a row action. */
export default function RequestButton({ onClick, disabled, className = "", children, ...props }) {
  const [pending, setPending] = useState(false)

  async function run(event) {
    setPending(true)
    try {
      await onClick(event)
    } finally {
      setPending(false)
    }
  }

  return (
    <button
      type="button"
      {...props}
      className={`loading-action ${className}`}
      disabled={disabled || pending}
      aria-busy={pending}
      onClick={run}
    >
      <span>{children}</span>
      {pending && <RupeeLoader inline />}
    </button>
  )
}
