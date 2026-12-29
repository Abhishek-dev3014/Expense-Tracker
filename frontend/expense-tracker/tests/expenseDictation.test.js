import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createDictation, speechEngine } from "../src/utils/expenseDictation.js"
import { normalizeSpokenExpenses as spoken } from "../src/utils/spokenExpenses.js"

test("all three speaking styles preserve the full ordered amount list after accurate recognition", () => {
  const fixture = (file) =>
    JSON.parse(readFileSync(new URL("../scripts/" + file, import.meta.url), "utf8"))
  const cases = fixture("fast-speech.json")
  for (const variants of [
    cases.map((row) => row[2]),
    fixture("amount-first.json"),
    fixture("with-rupees.json"),
  ]) {
    assert.equal(variants.length, cases.length)
    for (const [index, phrase] of variants.entries()) {
      const amounts = (spoken(phrase).match(/\d+(?:\.\d+)?/g) || []).map(Number)
      assert.deepEqual(amounts, cases[index][3], phrase)
    }
  }
})

test("recognizes spoken amounts and keeps purchase separators", () => {
  assert.equal(
    spoken(
      "I spent one hundred and twenty rupees on lunch, sixty on auto and two hundred and fifty on groceries.",
    ),
    "I spent 120 rupees on lunch, 60 on auto and 250 on groceries.",
  )
  assert.equal(
    spoken("chai twenty comma auto fifty-five new line rent twelve thousand"),
    "chai 20, auto 55, rent 12000",
  )
  assert.equal(spoken("rent one lakh twenty five thousand five hundred and ten"), "rent 125510")
  assert.equal(spoken("one hundred and tea sixty"), "100 and tea 60")
})

test("Hindi and Hinglish words work with numbers in both scripts", () => {
  assert.equal(spoken("आज एक सौ बीस रुपये का लंच और ऑटो साठ"), "आज 120 रुपये का लंच और ऑटो 60")
  assert.equal(spoken("कल २० रुपये की चाय और बस पैंतीस"), "कल 20 रुपये की चाय और बस 35")
  assert.equal(
    spoken("aaj ek sau bees ka lunch aur pachas ka auto"),
    "aaj 120 ka lunch aur 50 ka auto",
  )
  assert.equal(spoken("किराया दो हज़ार पाँच सौ"), "किराया 2500")
  assert.equal(spoken("सौ रुपये की चाय"), "100 रुपये की चाय")
})

test("Hinglish dictation keeps social context separate from rupee amounts", () => {
  assert.equal(spoken("doston ke saath chai bees rupaye"), "doston ke saath chai 20 rupaye")
  assert.equal(spoken("chai ke saath rupaye aur auto sattar"), "chai ke 60 rupaye aur auto 70")
  assert.equal(spoken("riksha chaalis aur coffee ek sau pachpan"), "riksha 40 aur coffee 155")
  assert.equal(
    spoken("chai pachchees, doodh paintalis aur auto pachhattar"),
    "chai 25, doodh 45 aur auto 75",
  )
  assert.equal(spoken("आज chai पच्चीस और auto chaalis"), "आज chai 25 और auto 40")
})

test("keeps paise, decimal digits, dates and grouped numbers intact", () => {
  assert.equal(spoken("coffee thirty rupees and five paise"), "coffee 30.05")
  assert.equal(spoken("tea fifty paise"), "tea 0.50")
  assert.equal(spoken("tea thirty point zero five rupees"), "tea 30.05 rupees")
  assert.equal(spoken("tea 30 rupees 50 paise"), "tea 30.50")
  assert.equal(spoken("tea twenty point five rupees"), "tea 20.5 rupees")
  assert.equal(spoken("rent ₹1,20,000.25 on 11/12/2026"), "rent ₹1,20,000.25 on 11/12/2026")
  assert.equal(spoken("tea minus fifty and coffee $20"), "tea minus 50 and coffee $20")
})

class FakeRecognition {
  start() {
    this.onstart()
  }
  stop() {
    this.stopped = true
  }
  abort() {
    this.aborted = true
    this.onend()
  }
  emit(...values) {
    this.onresult({
      results: values.map(([transcript, isFinal]) => ({ 0: { transcript }, isFinal })),
    })
  }
}

function setup(Engine = FakeRecognition) {
  let instance
  class Recognition extends Engine {
    constructor() {
      super()
      instance = this
    }
  }
  const states = []
  const finished = []
  const session = createDictation(Recognition, "hi-IN", {
    onState: (...event) => states.push(event),
    onFinish: (...event) => finished.push(event),
  })
  session.start()
  return { session, recognition: instance, states, finished }
}

test("requires a secure supported browser, including the WebKit variant", () => {
  assert.equal(speechEngine({ isSecureContext: false, SpeechRecognition: FakeRecognition }), null)
  assert.equal(speechEngine({}), null)
  assert.equal(speechEngine({ webkitSpeechRecognition: FakeRecognition }), FakeRecognition)
})

test("replaces interim hypotheses, waits for the last final result after stop and finishes once", () => {
  const { session, recognition, states, finished } = setup()
  assert.equal(recognition.lang, "hi-IN")
  assert.equal(recognition.interimResults, true)
  recognition.emit(["chai two", false])
  recognition.emit(["chai twenty", true], ["auto five", false])
  assert.deepEqual(states.at(-1), ["listening", "chai twenty auto five"])
  session.stop()
  assert.equal(recognition.stopped, true)
  assert.equal(finished.length, 0)
  recognition.emit(["chai twenty", true], ["auto fifty", true])
  recognition.onend()
  recognition.onend()
  assert.deepEqual(finished, [["chai 20 auto 50", ""]])
})

test("discard and dialog close suppress late results", () => {
  const { session, recognition, finished } = setup()
  recognition.emit(["tea twenty", true])
  session.cancel()
  recognition.emit(["coffee fifty", true])
  recognition.onend()
  assert.equal(recognition.aborted, true)
  assert.deepEqual(finished, [])
})

test("does not treat an incomplete amount as confirmed speech", () => {
  const { recognition, finished } = setup()
  recognition.emit(["tea twenty", true], ["auto five", false])
  recognition.onend()
  assert.equal(finished[0][0], "tea 20")
  assert.match(finished[0][1], /unclear/)
})

test("permission, network, startup and no-speech failures leave typing available", () => {
  for (const [error, pattern] of [
    ["not-allowed", /blocked/],
    ["network", /connect/],
    ["no-speech", /No speech/],
  ]) {
    const { recognition, finished } = setup()
    recognition.onerror({ error })
    assert.equal(finished.length, 1)
    assert.equal(finished[0][0], "")
    assert.match(finished[0][1], pattern)
  }
  const failed = setup(
    class extends FakeRecognition {
      start() {
        throw new Error()
      }
    },
  )
  assert.match(failed.finished[0][1], /start the microphone/)
})

test("pauses stop recognition and a hung engine cannot leave the mic open", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const { recognition, finished } = setup()
  recognition.emit(["tea 20", true])
  t.mock.timers.tick(4000)
  assert.equal(recognition.stopped, true)
  t.mock.timers.tick(5000)
  assert.equal(recognition.aborted, true)
  assert.equal(finished[0][0], "tea 20")
  assert.match(finished[0][1], /timed out/)
})

test("fast Hindi and Hinglish support joined scales, fractions and compact prices", () => {
  assert.equal(spoken("चाय२० दूध५० फिर राशन ढाईसौ रूपये"), "चाय 20 दूध 50 फिर राशन 250 रुपये")
  assert.equal(spoken("auto60 phir kirana dosau pachaas rupaiye"), "auto 60 phir kirana 250 rupaye")
  assert.equal(spoken("दवा डेढ़ सौ और बिजली ढाई हजार"), "दवा 150 और बिजली 2500")
  assert.equal(spoken("coffee sava sau aur cab paune do sau"), "coffee 125 aur cab 175")
  assert.equal(spoken("पेट्रोल साढ़े तीन सौ फिर सब्जी पौने दो सौ"), "पेट्रोल 350 फिर सब्जी 175")
  assert.equal(spoken("sawa do hazaar rent dhai sau cab"), "2250 rent 250 cab")
  assert.equal(spoken("kirana dohazaar dedh sau"), "kirana 2150")
  assert.equal(spoken("किराया ₹२.५ हज़ार और कैब 1.25 सौ"), "किराया ₹2500 और कैब 125")
  assert.equal(spoken("chai 20.50 rupees and rent 1.5 lakh"), "chai 20.50 rupees and rent 150000")
  assert.equal(spoken("दूध ढाई किलो 150"), "दूध ढाई किलो 150")
  assert.equal(spoken("Zee5 99, 1mg 450"), "Zee5 99, 1mg 450")
})

function final(...texts) {
  return Object.assign(
    texts.map((transcript) => ({ transcript })),
    { isFinal: true },
  )
}

test("final alternatives keep every segment, flag conflicting amounts and never overwrite the primary", () => {
  const { recognition, finished } = setup()
  assert.equal(recognition.maxAlternatives, 4)
  recognition.onresult({ results: [final("चाय बीस और किराना दो सौ"), final("पचास", "पंद्रह")] })
  recognition.onend()
  assert.deepEqual(finished, [
    [
      "चाय 20 और किराना 250",
      "",
      { alternatives: ["चाय 20 और किराना 215"], differentAmounts: true },
    ],
  ])
})

test("drops duplicate currency formatting and ignores withdrawn alternatives", () => {
  const { recognition, finished } = setup()
  recognition.onresult({ results: [final("chai 10", "chai 15")] })
  recognition.onresult({ results: [final("chai ₹20 auto RS 60", "chai 20 rupees auto 60")] })
  recognition.onend()
  assert.deepEqual(finished, [["chai ₹20 auto RS 60", ""]])
})

test("sound-alike alternatives require a choice and never invent prices", () => {
  const { recognition, finished } = setup()
  recognition.onresult({ results: [final("मित्रों ₹40 और ऑटो ₹7")] })
  recognition.onend()
  const [[text, warning, other]] = finished
  assert.equal(text, "मित्रों ₹40 और ऑटो ₹7")
  assert.match(warning, /सात.*साठ/)
  assert.deepEqual(other, { alternatives: ["मेट्रो ₹40 और ऑटो ₹7"], differentAmounts: false })
  const second = setup()
  second.recognition.emit(["₹150 का लॉन्च और दूध 40", true])
  second.recognition.onend()
  assert.deepEqual(second.finished[0][2].alternatives, ["₹150 का लंच और दूध 40"])
  const third = setup()
  third.recognition.emit(["दोस्तों के साथ काफी समय बिताया और चाय बीस", true])
  third.recognition.onend()
  assert.deepEqual(third.finished, [["दोस्तों के साथ काफी समय बिताया और चाय 20", ""]])
})
