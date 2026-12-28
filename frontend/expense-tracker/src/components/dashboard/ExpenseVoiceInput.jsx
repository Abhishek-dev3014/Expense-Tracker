import { useEffect, useRef, useState } from "react"
import { Mic, Square, X } from "lucide-react"
import { createDictation, speechEngine } from "../../utils/expenseDictation"

const labels = {
  starting: "Starting microphone…",
  listening: "Listening…",
  finishing: "Finishing…",
}

export default function ExpenseVoiceInput({ value, disabled, onChange, onError, onActive }) {
  const engine = speechEngine(window)
  const session = useRef(null)
  const [language, setLanguage] = useState("en-IN")
  const [phase, setPhase] = useState("")
  const [heard, setHeard] = useState("")

  useEffect(() => {
    function onVisibility() {
      if (document.hidden) session.current?.stop()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      session.current?.cancel()
      session.current = null
    }
  }, [])

  if (!engine)
    return (
      <p className="quick-voice-hint">
        Voice input isn’t available in this browser. Use your keyboard’s microphone or type below.
      </p>
    )

  function reset() {
    session.current = null
    onActive(false)
    setPhase("")
    setHeard("")
  }

  function listen() {
    if (session.current || disabled) return
    onError("")
    onActive(true)
    session.current = createDictation(engine, language, {
      onState(next, result) {
        setPhase(next)
        setHeard(result)
      },
      onFinish(text, error) {
        reset()
        if (text) {
          const combined = value.trim() ? value.trimEnd() + "\n" + text : text
          if (combined.length > 1000) {
            onError(
              "That recording would exceed 1,000 characters. Review this list first or speak a shorter note.",
            )
            return
          }
          onChange(combined)
        }
        onError(error)
      },
    })
    session.current.start()
  }

  return (
    <div className="quick-voice" data-active={!!phase}>
      <div className="quick-voice-controls">
        {phase ? (
          <>
            <span className="quick-voice-status" role="status">
              <span aria-hidden="true" className="quick-wave">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
              {labels[phase]}
            </span>
            <button
              type="button"
              className="quick-mic"
              disabled={phase !== "listening"}
              onClick={() => session.current?.stop()}
            >
              <Square size={13} fill="currentColor" aria-hidden="true" /> Stop
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Discard recording"
              onClick={() => {
                session.current?.cancel()
                reset()
              }}
            >
              <X size={17} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="quick-mic"
              disabled={disabled}
              aria-describedby="quick-voice-privacy"
              onClick={listen}
            >
              <Mic size={17} aria-hidden="true" /> {value.trim() ? "Speak more" : "Speak expenses"}
            </button>
            <select
              aria-label="Spoken language"
              value={language}
              disabled={disabled}
              onChange={(e) => setLanguage(e.target.value)}
            >
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">हिन्दी (भारत)</option>
            </select>
          </>
        )}
      </div>
      {phase ? (
        <p className="quick-heard" lang={language}>
          {heard ||
            (language === "hi-IN"
              ? "जैसे, चाय बीस रुपये और ऑटो साठ रुपये"
              : "Try “Tea twenty rupees and auto sixty”")}
        </p>
      ) : (
        <p className="quick-voice-hint" id="quick-voice-privacy">
          Your browser may send microphone audio to its speech service. Check the text before you
          review.
        </p>
      )}
    </div>
  )
}
