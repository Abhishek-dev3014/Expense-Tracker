import { normalizeSpokenExpenses } from "./spokenExpenses.js"

const speechErrors = {
  "not-allowed": "Microphone access is blocked. Allow it in site settings or type your expenses.",
  "service-not-allowed": "Voice input is disabled in this browser. Try keyboard dictation or type.",
  "audio-capture": "No microphone is available. Check your device or type your expenses.",
  network: "The speech service couldn’t connect. Check your connection or use keyboard dictation.",
  "language-not-supported": "This speech language is unavailable. Try the other language or type.",
  "no-speech": "No speech detected. Try again or type your expenses.",
}

export function speechEngine(browser) {
  if (browser.isSecureContext === false) return null
  return browser.SpeechRecognition || browser.webkitSpeechRecognition || null
}

// Each recognition event contains the updated result list. Interim hypotheses
// can be replaced or withdrawn, so never append partial results to the note.
export function createDictation(Engine, language, { onState, onFinish }) {
  let recognition
  let ended = false
  let stopping = false
  let lastFinal = ""
  let pending = ""
  let limitTimer, pauseTimer, finishTimer

  function finish(error = "", abort = false, discard = false) {
    if (ended) return
    ended = true
    clearTimeout(limitTimer)
    clearTimeout(pauseTimer)
    clearTimeout(finishTimer)
    if (abort) {
      try {
        recognition?.abort()
      } catch {
        /* Already disconnected. */
      }
    }
    if (!discard) {
      const text = normalizeSpokenExpenses(lastFinal)
      const warning = pending ? "The last words were unclear. Check the text or speak again." : ""
      onFinish(text, error || warning || (text ? "" : speechErrors["no-speech"]))
    }
  }

  function stop() {
    if (stopping || ended) return
    stopping = true
    onState("finishing", lastFinal + " " + pending)
    finishTimer = setTimeout(
      () => finish("Speech timed out. Check the text and try again.", true),
      5000,
    )
    try {
      recognition.stop()
    } catch {
      finish("Couldn’t finish dictation. Check the text and try again.", true)
    }
  }

  function start() {
    try {
      recognition = new Engine()
      recognition.lang = language
      recognition.continuous = true
      recognition.interimResults = true
      recognition.maxAlternatives = 1
      recognition.onstart = () => {
        if (!ended && !stopping) onState("listening", "")
      }
      recognition.onresult = (event) => {
        if (ended) return
        const results = Array.from(event.results)
        const transcript = (list) =>
          list
            .map((entry) => entry[0].transcript.trim())
            .join(" ")
            .trim()
        lastFinal = transcript(results.filter((item) => item.isFinal))
        pending = transcript(results.filter((item) => !item.isFinal))
        onState(stopping ? "finishing" : "listening", transcript(results))
        clearTimeout(pauseTimer)
        if (lastFinal && !pending && !stopping) pauseTimer = setTimeout(stop, 4000)
      }
      recognition.onerror = (event) =>
        finish(
          speechErrors[event.error] || "Voice input stopped. Try again or type your expenses.",
          true,
        )
      recognition.onend = () => finish()
      onState("starting", "")
      limitTimer = setTimeout(stop, 45000)
      recognition.start()
    } catch {
      finish("Couldn’t start the microphone. Check your browser permissions or type.", true)
    }
  }
  // Start after the caller owns the session, including for synchronous errors.
  return { start, stop, cancel: () => finish("", true, true) }
}
