// Optional macOS smoke check with Chrome and Playwright. Only synthesized audio
// is sent to the browser speech service. Never fall back to the microphone.
const { chromium } = require("playwright")
const { execFileSync } = require("node:child_process")
const { mkdtempSync, readFileSync, rmSync } = require("node:fs")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const cases = require("./fast-speech.json")
const guided = process.argv.includes("--amount-first")
  ? require("./amount-first.json")
  : process.argv.includes("--with-rupees")
    ? require("./with-rupees.json")
    : null

async function recognize({ audio, language }) {
  if ((await navigator.permissions.query({ name: "microphone" })).state !== "denied")
    throw new Error("The test requires microphone access to be denied")
  const { createDictation, speechEngine } = await import("/expenseDictation.js")
  const context = new AudioContext()
  const source = context.createBufferSource()
  const destination = context.createMediaStreamDestination()
  const [track] = destination.stream.getAudioTracks()
  try {
    source.buffer = await context.decodeAudioData(
      Uint8Array.from(atob(audio), (c) => c.charCodeAt(0)).buffer,
    )
    source.connect(destination)
    await context.resume()
    const Engine = speechEngine(window)
    class SyntheticInput extends Engine {
      start() {
        super.start(track)
      }
    }
    return await new Promise((resolve) => {
      let playing = false
      const session = createDictation(SyntheticInput, language, {
        onState(phase) {
          if (phase !== "listening" || playing) return
          playing = true
          source.start(context.currentTime + 0.4)
        },
        onFinish(text, error, other) {
          resolve({ seconds: source.buffer.duration, text, error, other })
        },
      })
      source.onended = () => setTimeout(session.stop, 1200)
      session.start()
    })
  } finally {
    track.stop()
    await context.close()
  }
}

async function run() {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-fake-device-for-media-stream", "--mute-audio"],
  })
  const dir = mkdtempSync(join(tmpdir(), "fintrack-speech-"))
  try {
    const page = await browser.newPage({ permissions: [] })
    await page.route("https://localhost/**", (route) => {
      const path = new URL(route.request().url()).pathname
      if (path === "/")
        return route.fulfill({ contentType: "text/html", body: "<title>Audio test</title>" })
      if (!["/expenseDictation.js", "/spokenExpenses.js"].includes(path)) return route.abort()
      return route.fulfill({
        contentType: "text/javascript",
        path: join(__dirname, "../src/utils", path),
      })
    })
    await page.goto("https://localhost/")
    for (const [index, [voice, rate, phrase, amounts, categories]] of cases.entries()) {
      const file = join(dir, String(index))
      execFileSync("say", [
        "-v",
        voice,
        "-r",
        String(rate),
        "-o",
        file + ".aiff",
        guided ? guided[index] : phrase,
      ])
      execFileSync("afconvert", [
        "-f",
        "WAVE",
        "-d",
        "LEI16@16000",
        "-c",
        "1",
        file + ".aiff",
        file + ".wav",
      ])
      const sample = await page.evaluate(recognize, {
        audio: readFileSync(file + ".wav", "base64"),
        language: voice === "Lekha" ? "hi-IN" : "en-IN",
      })
      const actual = (sample.text.match(/\d+(?:\.\d+)?/g) || []).map(Number)
      const exact = JSON.stringify(actual) === JSON.stringify(amounts)
      console.log(JSON.stringify({ index, rate, amounts, categories, exact, ...sample }))
      if (sample.error && !sample.text) process.exitCode = 1
    }
  } finally {
    await browser.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
