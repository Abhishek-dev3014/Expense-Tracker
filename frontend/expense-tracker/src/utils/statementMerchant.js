// Rule-based entity extraction for statement narrations, including common UPI rail layouts.
// Keep product qualifiers (e.g. Instamart vs food delivery) before the broader brand.
const aliases = [
  [/^(?:swiggy\s*)?instamart\b/i, "Swiggy Instamart"],
  [/^swiggy(?:\s*(?:food|limited|ltd|india|pvt|private|payments?))*$/i, "Swiggy"],
  [/^zomato(?:\s*(?:food|limited|ltd|india|pvt|private|payments?))*$/i, "Zomato"],
  [/^big\s*basket\b/i, "BigBasket"],
  [/^blink\s*it\b/i, "Blinkit"],
  [/^uber(?:\s*(?:india|trips?|rides?|systems|pvt|ltd))*$/i, "Uber"],
  [/^ola\s*(?:cab[s]?|rides?)$/i, "Ola"],
  [/^irctc\b/i, "IRCTC"],
  [/^dmrc\b/i, "Delhi Metro"],
  [/^netflix\b/i, "Netflix"],
  [/^spotify\b/i, "Spotify"],
  [/^amazon\s*(?:marketplace|seller services|shopping|retail)\b/i, "Amazon"],
]
const rail = /^(?:(?:upi|imps|neft|rtgs|pos|vpa|p2[amp]|dr|cr|trf|ach|ecs|inb|txn|card purchase|debit card|paid to|received from|sent to|payment to|transfer to|transfer from|upi payment|upi transfer|upi txn|debit|credit|refund from)\b[\s:/*.|-]*)+/i
const refPattern = /\b(?:utr|rrn|ref(?:erence)?(?: no)?|upi transaction id)[\s:#/-]*([a-z0-9]{8,32})\b/i
const upiNumber = /(?:^|\D)(\d{12})(?!\d)/
const risk = [
  [/\b(?:refund(?:ed)?|revers(?:al|ed)|rev|revert(?:ed)?|cash\s?back|chargeback|rfd|ret(?:urn)? payment)\b|रिफंड|वापसी/i, "Possible refund or reversal"],
  [/\b(?:self(?:\s*(?:transfer|trf))?|own\s*(?:a\/?c|acct|account)|(?:to|from) my (?:bank|account)|internal transfer|sweep (?:in|out))\b|स्वयं/i, "Possible self-transfer"],
]
export function extractMerchant(raw, reference = "") {
  if (raw.length > 1000) return { title: "", id: "", transfer: "", reason: "Check long description" }
  const text = raw.normalize("NFKC").replace(/\s+/g, " ").trim()
  const found = [reference.trim(), text.match(refPattern)?.[1], /\bUPI\b/i.test(text) && text.match(upiNumber)?.[1]]
  const id = found.find(s => s && /^(?=.*\d)[a-z0-9-]{8,40}$/i.test(s) && !/^0+$/.test(s))?.toUpperCase() || ""
  const transfer = risk.find(([pattern]) => pattern.test(text))?.[1] || ""
  const failed = /\b(?:failed|failure|pending|cancelled|declined|unsuccessful|processing)\b/i.test(text)
  const salary = /\b(?:salary|payroll)\b|वेतन/i.test(text)
  const cleaned = text.replace(refPattern, " ").replace(/[\p{L}\p{N}._+]+@[\w.]+/gu, " ")
    .replace(/\b[a-z]{4}0[a-z0-9]{6}\b/gi, " ")
    .replace(/(?:[x*]{3,})\s*\d{2,6}\b/gi, " ")
    .replace(/(?:\b(?:a\/?c|account|mobile|card)\s*(?:no\.?)?\s*[:#]?\s*)?[x*]*\d(?:[ -]?\d){5,}/gi, " ")
    .replace(/\b(?:[a-z]*\d{6,}[a-z0-9]*|[x*]{2,}\d+)\b/gi, " ")
    .replace(rail, "").replace(/^[\s./:|-]+/, "").replace(rail, "")
  const segments = cleaned.split(/\s*[/|*]\s*|\s*-\s*/).map(s => s.trim())
    .filter(s => /\p{L}/u.test(s) && !/^(?:dr|cr|hdfc|icici|sbin|axis|yesb|okaxis|p2[amp]|upi|payment|pay|txn|bank|ref|vpa)$/i.test(s))
  let title = /^(?:upi|imps|neft|rtgs|pos)\b/i.test(text) ? segments[0] || "" : cleaned
  if (/^(?:imps|neft)\b/i.test(text) && segments.length > 1 && /^(?:imps-\d+-|neft dr-[^-]+-)/i.test(text)) {
    title = segments.at(-1)
  }
  title = title.replace(/[\s./:|-]+$/, "").replace(/\s+/g, " ").trim()
  const alias = aliases.find(([pattern]) => pattern.test(title))?.[1]
  const uncertain = !alias && /\b(?:p2p|imps|neft|rtgs|fund transfer|money transfer|transferred|sent to|transfer to|transfer from)\b/i.test(text)
  const cash = /\b(?:atm (?:cash|withdrawal)|cash withdrawal|(?:credit )?card (?:repayment|bill payment))\b/i.test(text)
  const reason = failed ? "Check payment status" : transfer || (cash ? "Check cash movement or card repayment" :
    !salary && uncertain ? "Check transfer recipient" : "")
  return { title: title.length > 200 || !/\p{L}/u.test(title) ? "" : alias || title,
    id, transfer, salary, reason }
}

export async function transactionFields(row) {
  const { date, title, amount, type, id } = row
  let reference = null
  if (id) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id))
    reference = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("")
  }
  return { date, title: title.trim(), amount, type, reference }
}
