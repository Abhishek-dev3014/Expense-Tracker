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

// Currency formatting alone shouldn't produce a second reading. Keep numbers,
// negatives, dates and word boundaries significant when comparing candidates.
function readingKey(text) {
  return text
    .toLowerCase()
    .replace(/₹|(?:^|\s)(?:rs\.?|inr|rupees?|rupaye|रुपये)(?=\s|$)/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const digits = (text) => (text.match(/\d+(?:[.,]\d+)*/g) || []).join("|")

// Never repair a name or a price silently. Offer familiar sound-alikes only
// next to an amount in a dictated shopping list.
const soundsLike = new Map([
  ["chahe", "chai"],
  ["चाहे", "चाय"],
  ["चाई", "चाय"],
  ["काफी", "कॉफी"],
  ["काफ़ी", "कॉफ़ी"],
  ["cofee", "coffee"],
  ["मित्रों", "मेट्रो"],
  ["मैट्रो", "मेट्रो"],
  ["किरण", "किराना"],
  ["आटो", "ऑटो"],
  ["otto", "auto"],
  ["लॉन्च", "लंच"],
])

function readings(segments) {
  const primary = segments.map((choices) => choices[0])
  const text = normalizeSpokenExpenses(primary.join(" "))
  const seen = new Set([readingKey(text)])
  const alternatives = []
  let differentAmounts = false
  function offer(option) {
    const key = readingKey(option)
    if (!key || seen.has(key)) return
    seen.add(key)
    if (digits(option) !== digits(text)) differentAmounts = true
    alternatives.push(option)
  }
  // Change one segment at a time. Normalize the full sentence because a
  // single amount (e.g. "दो सौ" + "पचास") can span multiple final results.
  for (const [i, choices] of segments.entries()) {
    for (const choice of choices.slice(1)) {
      const copy = [...primary]
      copy[i] = choice
      offer(normalizeSpokenExpenses(copy.join(" ")))
    }
  }
  for (const match of text.matchAll(/[\p{L}\p{M}]+/gu)) {
    const replacement = soundsLike.get(match[0].toLowerCase())
    if (!replacement) continue
    const before = text.slice(0, match.index)
    const after = text.slice(match.index + match[0].length)
    if (
      /^\s+(?:₹|rs\.?\s*)?\d/i.test(after) ||
      /\d\s+(?:(?:rupees?|rupaye|रुपये)\s+)?(?:(?:ka|ki|ke|for|का|की|के)\s+)?$/i.test(before)
    )
      offer(before + replacement + after)
  }
  return { text, alternatives, differentAmounts }
}

// Each recognition event contains the updated result list. Interim hypotheses
// can be replaced or withdrawn, so never append partial results to the note.
export function createDictation(Engine, language, { onState, onFinish }) {
  let recognition
  let ended = false
  let stopping = false
  let lastFinal = ""
  let segments = []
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
      const { text, alternatives, differentAmounts } = readings(segments)
      const warning = pending ? "The last words were unclear. Check the text or speak again." : ""
      const checkSeven =
        language === "hi-IN" && /(?:^|[\s₹])7(?=\s|[।,!?]|$)|(?:^|\s)साथ\s+रुपये/u.test(text)
          ? "Check सात (₹7) and साठ (₹60). They can sound alike."
          : ""
      const message = error || warning || checkSeven || (text ? "" : speechErrors["no-speech"])
      if (alternatives.length) onFinish(text, message, { alternatives, differentAmounts })
      else onFinish(text, message)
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
      recognition.maxAlternatives = 4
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
        segments = results
          .filter((item) => item.isFinal)
          .map((item) =>
            Array.from({ length: Math.min(item.length ?? 1, 4) }, (_, i) =>
              item[i].transcript.trim(),
            ),
          )
        lastFinal = segments
          .map((choices) => choices[0])
          .join(" ")
          .trim()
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
