import test from "node:test"
import assert from "node:assert/strict"
import { checkMapping, parseStatementCsv, statementDate, statementRows, suggestMapping } from "../src/utils/importTransactions.js"
import { extractMerchant, transactionFields } from "../src/utils/statementMerchant.js"
import { parsePdfPages } from "../src/utils/statementPdf.js"
import { complete, flagNewMatches, reviewRows, reviewedBatch, sumRupees } from "../src/utils/statementReview.js"

function read(text, overrides = {}) {
  const table = parseStatementCsv(text)
  return statementRows(table, { ...suggestMapping(table), ...overrides })
}

test("Indian bank preamble, alternate separators, value date, quoted multiline and split amounts", () => {
  for (const separator of [",", ";", "\t"]) {
    const data = [
      ["Synthetic statement"],
      ["Txn Date", "Value Date", "Narration", "Withdrawal Amt.", "Deposit Amt.", "Balance"],
      ["04/05/2025", "06/05/2025", '"UPI/DR/101010101099/SWIGGY/HDFC/name@bank"', '"1,23,456.50"', "0", "90"],
      ["05-May-25", "06/05/2025", '"March\n Salary"', "-", "₹80000", "100"],
    ].map(r => r.join(separator)).join("\r\n")
    const rows = read(data)
    assert.deepEqual(rows.map(r => [r.date, r.title, r.type, r.amount]), [
      ["2025-05-04", "Swiggy", "expense", "123456.50"], ["2025-05-05", "March Salary", "income", "80000"],
    ])
  }
})

test("strict date boundaries and explicit US dates do not roll into the following month", () => {
  for (const text of ["31/04/25", "29 Feb 2025", "2025-02-00", "15/13/2025", "next Friday", "2025-03-01 extra"])
    assert.equal(statementDate(text), "")
  assert.equal(statementDate("03/07/25", "mdy"), "2025-03-07")
  assert.equal(statementDate("2024-02-29T23:00:00Z"), "2024-02-29")
  assert.equal(statementDate("Mar 20, 2024"), "2024-03-20")
  assert.equal(statementDate("29 Feb 24 02:30 PM"), "2024-02-29")
})

test("positive-only amounts need an explicit convention, signed and CR/DR amounts work", () => {
  const header = "Transaction Date,Description,Amount (INR)\n"
  assert.throws(() => read(header + "1/2/25,Uber,10"), /Choose/)
  const signed = read(header + "1/2/25,Uber,(20.05)\n2/2/25,Salary,₹25000\n3/2/25,Cafe,Rs. 80 DR\n4/2/25,Bank,125Cr")
  assert.deepEqual(signed.map(r => [r.type,r.amount]), [["expense","20.05"],["income","25000"],["expense","80"],["income","125"]])
  assert.throws(() => checkMapping({ title: "Date", date: "Date", amount: "Amount", type: "signed" }), /different/)
})

test("mixed directions, conflicting signs and non-INR currencies stay out of automatic import", () => {
  const rows = read("Date,Merchant,Amount,Dr/Cr,Currency\n" +
    "1.4.25,Grocery,42.50,DR,INR\n1.4.25,Salary,93500,Cr,INR\n1.4.25,Cafe,-40,Cr,INR\n" +
    "1.4.25,Cafe,25,DR,USD\n1.4.25,Cafe,0,DR,INR\n1.4.25,Cafe,12.111,DR,INR\n1.4.25,Cafe,10,UPI,INR")
  assert.deepEqual(rows.map(complete), [true,true,false,false,false,false,false])
  const split = read("Date,Details,Debit,Credit\n1/1/25,Cafe,42,34\n2/1/25,Cafe,0,0\n3/1/25,Cafe,xyz,1")
  assert.equal(split.some(complete), false)
  const conflicts = read("Date,Details,Debit,Credit\n1/1/25,UPI/CR/123456789789/BigBasket,100,\n2/1/25,Cafe,1₹2,")
  assert.match(conflicts[0].reasons.join(" "), /direction/)
  assert.equal(complete(conflicts[1]), false)
})

test("payment identifiers stay local and normalized merchant qualifiers survive", async () => {
  const cases = [
    ["UPI/DR/456123456789/Swiggy Instamart/HDFC/swiggy@pay", "Swiggy Instamart"],
    ["UPI-ZOMATO PRIVATE LIMITED-zomato@okaxis-012345678911", "Zomato"],
    ["Paid to Uber India", "Uber"], ["POS Ola Cabs", "Ola"], ["UPI/DR/100000000012/चाय/HDFC", "चाय"],
    ["UPI/DR/123456789001/Big Basket/HDFC/x@y", "BigBasket"], ["UPI/123456789002/DMRC", "Delhi Metro"],
    ["UPI/CR/123456789003/NEHA/SBI", "NEHA"], ["Refund from Myntra", "Myntra"],
    ["NEFT Dr-SBI0000002-DEMO NAME-College Tuition", "College Tuition"],
    ["IMPS-1000000000-TEST USER-HDFC-Zepto", "Zepto"], ["UPI/DR/401010101010/merchant@pay", ""],
  ]
  for (const [source, name] of cases) assert.equal(extractMerchant(source).title, name, source)
  const [row] = read("Date,Narration,Amount\n2025-02-01," + cases[0][0] + ",-100")
  const entry = await transactionFields(row)
  assert.match(entry.reference, /^[a-f0-9]{64}$/)
  assert.doesNotMatch(JSON.stringify(entry), /456123456789|@pay|HDFC/)
  assert.deepEqual(Object.keys(entry).sort(), ["amount","date","reference","title","type"])
})

test("preview keeps exceptions unselected and merges only valid rows with server predictions", async () => {
  const rows = read("Date,Narration,Amount,Status\n" + [
    "1/2/25,Uber,-120,Success","31/2/25,Taxi,-40,Success","2/2/25,Refund from Uber,80,Success",
    "2/2/25,UPI/SELF TRANSFER,-100,Success","3/2/25,Uber,-120,Success","4/2/25,Uber,-75,Pending","5/2/25,Gopal,-80,Success",
  ].join("\n"))
  const ok = {ready:true,category:"Transport",status:"predicted",score:.88}
  const preview = {requestId:"test",today:"2025-03-01",categories:{expense:["Transport"],income:["Other"]},
    suggestions:[ok,{category:"Other",ready:true},ok,{...ok,duplicate:"Same reference",ready:false},ok,{ready:false,status:"unavailable"}]}
  const draft = reviewRows(rows,preview)
  assert.deepEqual(draft.map(d=>d.group),["ready","review","transfer","transfer","duplicate","review","review"])
  assert.deepEqual(draft.map(d=>d.selected),[true,false,false,false,false,false,false])
  assert.equal((await reviewedBatch(draft,preview)).entries.length,1)
  draft[1].selected = true
  await assert.rejects(reviewedBatch(draft,preview), /Check/)
  Object.assign(draft[1],{date:"2025-02-28",category:"Transport",remember:true})
  draft[4].selected = true
  const confirmed = await reviewedBatch(draft,preview)
  assert.equal(confirmed.entries.length,3)
  assert.equal(confirmed.entries[1].remember,true)
  assert.equal(confirmed.entries[2].acceptDuplicate,true)
  assert.equal(sumRupees(draft,"expense"),"₹280")
  assert.throws(() => reviewRows(rows,{...preview,suggestions:[]}),/incomplete/)
})

test("paise totals stay exact for the largest supported statement", () => {
  const csv = "Txn Date,Description,Amount\n" + "2025-01-02,Cafe,-999999999999.99\n".repeat(1000)
  assert.equal(sumRupees(read(csv).map(row => ({...row,selected:true})),"expense"), "₹99,99,99,99,99,99,990")
  assert.throws(() => read(csv + "2025-01-02,Cafe,-1"),/1,000/)
})

test("a merchant column cannot hide risk or reference details in a second narration", () => {
  const [row] = read("Date,Merchant,Narration,Amount,Ref No\n2025-01-02,Swiggy,UPI/CR/456789012345/Refund,+100,-")
  assert.equal(row.title, "Swiggy")
  assert.equal(row.id, "456789012345")
  assert.match(row.transfer, /refund/)
  assert.equal(statementDate("10-Marmalade-2025"), "")
  assert.throws(() => read("Date,Narration,Amount\n2025-01-02,Bank,20 DR\n2025-01-03,Cafe,75"), /Choose/)
})

test("an edited match found at confirmation is deselected without losing other edits", () => {
  const rows = [{ selected: false }, { selected: true, category: "Custom", reasons: [] }, { selected: true }]
  const next = flagNewMatches(rows, [{ duplicate: "Same reference" }, { duplicate: "" }])
  assert.deepEqual(next.map(r => r.selected), [false,false,true])
  assert.equal(next[1].group, "duplicate")
  assert.equal(next[1].category, "Custom")
  assert.equal(next[1].reasons[0], "Same reference")
})

const item = (str, x, y) => ({str, transform:[1,0,0,1,x,y], width:str.length*5})
test("PDF columns, line wrapping, repeated headers and balances remain distinct", () => {
  const head = ["Date","Description","Debit","Credit","Balance"].map((v,i)=>item(v,20+110*i,700))
  const page = [...head,item("12-04-25",20,670),item("UPI/DR/123456789012/",130,670),item("65.50",240,670),
    item("90000",460,670),item("Uber",130,659),item("13-04-25",20,640),item("Salary",130,640),item("40000",350,640)]
  const table = parsePdfPages([page,page])
  const rows = statementRows(table,suggestMapping(table))
  assert.equal(rows.length,4)
  assert.deepEqual(rows.map(r=>[r.title,r.amount]),[["Uber","65.50"],["Salary","40000"],["Uber","65.50"],["Salary","40000"]])
  assert.throws(()=>parsePdfPages([page,[item("Image only",10,700)]]),/layout/)
  assert.throws(()=>parsePdfPages([page,[]]),/scans/)
  assert.throws(()=>parsePdfPages([[...page,item("2900",240,600)]]),/layout/)
})

test("UPI PDF payment lists require one identifiable payment per date block", () => {
  const page=[item("03 Jan 2025",10,650),item("Paid to Cafe",130,650),item("₹ 175",340,650),
    item("UPI transaction ID: 100000000000",130,632),item("Jan 6, 2025",10,610),
    item("Received from Ravi",130,610),item("INR 500.25",340,610)]
  const table=parsePdfPages([page])
  assert.deepEqual(statementRows(table,suggestMapping(table)).map(r=>[r.title,r.type,r.amount]),
    [["Cafe","expense","175"],["Ravi","income","500.25"]])
  assert.throws(()=>parsePdfPages([[...page,item("₹ 15",340,590)]]),/layout/)
})
