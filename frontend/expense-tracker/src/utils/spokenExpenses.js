// Convert only recognized number phrases. The editable result goes through the
// same review and server-side validation as typed notes.
const numbers = new Map()
function register(words, start = 0, step = 1) {
  words.split(" ").forEach((word, index) => numbers.set(word, start + index * step))
}
register(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen",
)
register("twenty thirty forty fifty sixty seventy eighty ninety", 20, 10)
register(
  "शून्य एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस",
)
register("बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस", 20)
register("तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस", 30)
register("चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास", 40)
register("पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ", 50)
register("साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर", 60)
register("सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्नासी", 70)
register("अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सतासी अट्ठासी नवासी", 80)
register("नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे", 90)
register(
  "zero ek do teen chaar paanch chhe saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis",
)
register("bees ikkis bais teis chaubis pachis chhabbis sattais atthais untis", 20)
register("tees iktis battis teintis chauntis paintis chhattis saintis adtis untalis", 30)
register(
  "chalis iktalis bayalis taintalis chawalis paintalis chhiyalis saintalis adtalis unchas",
  40,
)
register("pachas ikyavan bavan tirpan chauvan pachpan chhappan sattavan atthavan unsath", 50)
register("saath iksath basath tirsath chaunsath painsath chhiyasath sadsath adsath unhattar", 60)
register(
  "sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satahattar athhattar unasi",
  70,
)
register("assi ikyasi bayasi tirasi chaurasi pachasi chhiyasi satasi atthasi navasi", 80)
register("nabbe ikyanve banve tiranve chauranve pachanve chhiyanve sattanve atthanve ninyanve", 90)
for (const [word, value] of Object.entries({
  पाँच: 5,
  छः: 6,
  छ: 6,
  che: 6,
  cheh: 6,
  chhah: 6,
  aat: 8,
  पन्द्रह: 15,
  char: 4,
  panch: 5,
  dus: 10,
  ikkees: 21,
  baais: 22,
  baees: 22,
  chaubees: 24,
  pachees: 25,
  pachchees: 25,
  pachchis: 25,
  pantees: 35,
  paintees: 35,
  chaalis: 40,
  paintaalis: 45,
  pachaas: 50,
  sath: 60,
  saathh: 60,
  pachattar: 75,
  assee: 80,
  pachchaasi: 85,
}))
  numbers.set(word, value)

const hundreds = new Set(["hundred", "सौ", "sau"])
const scales = new Map([
  ["thousand", 1000],
  ["hazar", 1000],
  ["hazaar", 1000],
  ["hajar", 1000],
  ["hajaar", 1000],
  ["हजार", 1000],
  ["हज़ार", 1000],
  ["lakh", 100000],
  ["lakhs", 100000],
  ["लाख", 100000],
])
const joiners = new Set(["and", "और", "aur"])
const numeric = (word) => (/^\d{1,2}$/.test(word) ? Number(word) : numbers.get(word))

const fraction = new Map([
  ["dedh", 1.5],
  ["derh", 1.5],
  ["डेढ़", 1.5],
  ["डेढ", 1.5],
  ["dhai", 2.5],
  ["dhaai", 2.5],
  ["ढाई", 2.5],
  ["अढ़ाई", 2.5],
])
const offset = new Map([
  ["sava", 0.25],
  ["sawa", 0.25],
  ["सवा", 0.25],
  ["saadhe", 0.5],
  ["sadhe", 0.5],
  ["saade", 0.5],
  ["साढ़े", 0.5],
  ["साढे", 0.5],
  ["paune", -0.25],
  ["pauney", -0.25],
  ["पौने", -0.25],
])

// Accept a fractional multiplier only next to a scale. "Dhai kilo" is a quantity.
function multiplier(words, start) {
  const word = words[start]
  let value = fraction.get(word)
  let end = start + 1
  if (offset.has(word)) {
    const base = numeric(words[end])
    if (base > 0) end++
    else if (offset.get(word) === 0.5 || base === 0) return null
    value = (base ?? 1) + offset.get(word)
  }
  if (value && (hundreds.has(words[end]) || scales.has(words[end]))) return { value, end }
  return null
}

function readAmount(words, start) {
  let i = start
  function small() {
    const multiple = multiplier(words, i)
    if (multiple) {
      i = multiple.end
      return multiple.value
    }
    const value = numeric(words[i])
    if (value === undefined) return 0
    i++
    const unit = numbers.get(words[i])
    if (value >= 20 && value % 10 === 0 && unit > 0 && unit < 10 && words[i - 1].endsWith("ty")) {
      i++
      return value + unit
    }
    return value
  }
  function group() {
    const value = small()
    if (!hundreds.has(words[i]) || numeric(words[i - 1]) === 0) return value
    i++
    if (!Number.isInteger(value)) return value * 100
    if (joiners.has(words[i]) && numeric(words[i + 1]) !== undefined) i++
    return (value || 1) * 100 + small()
  }
  let value = 0
  let part = group()
  for (const factor of [100000, 1000]) {
    if (scales.get(words[i]) !== factor || part === 0) continue
    value += part * factor
    i++
    if (joiners.has(words[i]) && numeric(words[i + 1]) !== undefined) i++
    part = group()
  }
  return { value: value + part, end: i }
}

// Fast speech can fuse the multiplier and scale into one token. Avoid splitting
// arbitrary merchant names or codes such as Zee5 and 1mg.
function expandCompound(token) {
  const word = token.toLowerCase()
  for (const suffix of [
    "sau",
    "सौ",
    "hazar",
    "hazaar",
    "hajar",
    "hajaar",
    "हजार",
    "हज़ार",
    "lakh",
    "लाख",
  ]) {
    if (!word.endsWith(suffix)) continue
    const base = word.slice(0, -suffix.length)
    if (numeric(base) > 0 || fraction.has(base) || offset.get(base) === 0.25)
      return base + " " + suffix
  }
  return token
}

const purchaseNames = new Set(
  "chai chaay tea coffee auto taxi cab bus metro lunch dinner petrol diesel milk doodh dudh sabzi kirana rent kiraya bijli recharge चाय कॉफी कॉफ़ी ऑटो टैक्सी बस मेट्रो लंच खाना पेट्रोल दूध सब्जी किराना किराया बिजली रिचार्ज".split(
    " ",
  ),
)

export function normalizeSpokenExpenses(transcript) {
  const text = transcript
    .normalize("NFKC")
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
    // Some engines render "ढाई हजार" as "2.5 हजार". Scale both
    // sides of the decimal together, never just the trailing digit.
    .replace(
      /(^|[\s₹])(\d{1,2})\.(\d{1,2})\s*(सौ|sau|hundred|हज़?ार|ha[zj]aa?r|thousand|लाख|lakhs?)(?=\s|[।,.!?]|$)/giu,
      (_, gap, whole, part, word) => {
        const factor = scales.get(word.toLowerCase()) ?? 100
        return gap + ((Number(whole) * 100 + Number(part.padEnd(2, "0"))) * factor) / 100
      },
    )
    .replace(/[\p{L}\p{M}\d]+/gu, (token) => {
      const parts = token.match(/^([\p{L}\p{M}]+)(\d+)$/u)
      if (parts && purchaseNames.has(parts[1].toLowerCase())) return parts[1] + " " + parts[2]
      return expandCompound(token)
    })
    .replace(
      /(^|[\s\d])(?:rupe|rupaiye|rupaiya|rupaya|rupay|रुपए|रुपये|रूपये|रूपए|रुपया|रुपीस|रुपीज़?)(?=\s|[।,.!?]|$)/giu,
      (match, gap) => gap + (/[a-z]/i.test(match) ? "rupaye" : "रुपये"),
    )
    .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(?=[a-z])/gi, "$1 ")
    .replace(/\b(?:comma|new line)\b/gi, ",")
    .replace(/(?:^|\s)कॉमा(?=\s|$)/gu, ",")
    .replace(/किए(?=\s|[।,.!?]|$)/gu, "किये")
    .trim()
  const tokens = [...text.matchAll(/[\p{L}\p{M}\d]+|[^\s]/gu)]
  const words = tokens.map(([token]) => token.toLowerCase())
  // In "doston ke saath chai", saath means "with". Keep explicit
  // amounts like "chai ke saath rupaye" and "saath hazaar" numeric.
  for (let i = 1; i < words.length; i++) {
    if (
      /^(ke|के)$/.test(words[i - 1]) &&
      /^(saath|sath)$/.test(words[i]) &&
      !/^(rupees?|rupay[ea]?|रुपये|रुपए|rs|₹|paise|पैसे)$/.test(words[i + 1]) &&
      !scales.has(words[i + 1]) &&
      !hundreds.has(words[i + 1])
    ) {
      words[i] = "with"
    }
  }
  let result = ""
  let from = 0
  for (let i = 0; i < tokens.length;) {
    const word = words[i]
    if (
      numeric(word) === undefined &&
      !multiplier(words, i) &&
      (!hundreds.has(word) || numeric(words[i - 1]) === 0)
    ) {
      i++
      continue
    }
    const { value, end } = readAmount(words, i)
    if (end === i + 1 && /^\d+$/.test(word)) {
      i++
      continue
    }
    result += text.slice(from, tokens[i].index) + value
    from = tokens[end - 1].index + tokens[end - 1][0].length
    i = end
  }
  return (result + text.slice(from))
    .replace(
      /(\d+)\s*(?:rupees?|rupaye?|रुपये|रुपए)\s+(?:(?:and|और|aur)\s+)?(\d{1,2})\s*(?:paise|paisa|पैसे)(?=\s|[,.।!?]|$)/giu,
      (_, rupees, paise) => rupees + "." + paise.padStart(2, "0"),
    )
    .replace(
      /(^|\s)(\d+)\s*(?:paise|paisa|पैसे)(?=\s|[,.।!?]|$)/giu,
      (_, gap, amount) =>
        gap + (amount.slice(0, -2) || "0") + "." + amount.slice(-2).padStart(2, "0"),
    )
    .replace(/(\d+)\s+(?:point|दशमलव)\s+(\d)\s+(\d)(?!\d)/giu, "$1.$2$3")
    .replace(/(\d+)\s+(?:point|दशमलव)\s+(\d{1,2})(?!\d)/giu, "$1.$2")
    .replace(/(^|\s)(?:rupees?|rupaye?|रुपये|रुपए)\s+(?=\d)/giu, "$1₹")
    .replace(/\s+,/g, ",")
}
