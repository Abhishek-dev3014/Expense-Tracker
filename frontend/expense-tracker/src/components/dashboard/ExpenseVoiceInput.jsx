import { useEffect, useRef, useState } from "react"
import { Mic, Square, X } from "lucide-react"
import { createDictation, speechEngine } from "../../utils/expenseDictation"

const labels = {
  starting: "Starting microphone…",
  listening: "Listening…",
  finishing: "Finishing…",
}

export default function ExpenseVoiceInput({
  value,
  disabled,
  language,
  onLanguageChange,
  onChange,
  onError,
  onActive,
}) {
  const engine = speechEngine(window)
  const session = useRef(null)
  const [phase, setPhase] = useState("")
  const [heard, setHeard] = useState("")
  const [readings, setReadings] = useState(null)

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
    setReadings(null)
    onError("")
    onActive(true)
    session.current = createDictation(engine, language, {
      onState(next, result) {
        setPhase(next)
        setHeard(result)
      },
      onFinish(text, error, other) {
        reset()
        if (text) {
          const prefix = value.trim() ? value.trimEnd() + "\n" : ""
          const combined = prefix + text
          if (combined.length > 1000) {
            onError(
              "That recording would exceed 1,000 characters. Review this list first or speak a shorter note.",
            )
            return
          }
          if (other) {
            const options = [text, ...other.alternatives].filter(
              (option) => prefix.length + option.length <= 1000,
            )
            setReadings({ prefix, options, conflict: other.differentAmounts })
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
              onChange={(e) => onLanguageChange(e.target.value)}
            >
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">हिन्दी / Hinglish</option>
            </select>
          </>
        )}
      </div>
      {phase ? (
        <p className="quick-heard" lang={language}>
          {heard ||
            (language === "hi-IN"
              ? "बीस रुपये की चाय और ढाई सौ रुपये का किराना"
              : "Try “Tea twenty rupees and auto sixty”")}
        </p>
      ) : (
        <p className="quick-voice-hint" id="quick-voice-privacy">
          {language === "hi-IN" && !value.trim() && (
            <span lang="hi">
              हर रकम के साथ “रुपये” बोलें। जैसे, बीस रुपये की चाय और पचास रुपये का दूध।{" "}
            </span>
          )}
          Your browser may send audio to its speech service. Check every amount before saving.
        </p>
      )}
      {!phase && readings && readings.options.some((text) => readings.prefix + text === value) && (
        <div className="quick-readings">
          <p role="status">
            {readings.conflict
              ? "Different amounts were heard. Check the numbers or edit the note."
              : "Did you mean one of these?"}
          </p>
          {readings.options.length > 1 &&
            readings.options.map((text) => (
              <button
                type="button"
                key={text}
                disabled={disabled}
                aria-pressed={value === readings.prefix + text}
                onClick={() => onChange(readings.prefix + text)}
              >
                {text}
              </button>
            ))}
        </div>
      )}
    </div>
  )
}
