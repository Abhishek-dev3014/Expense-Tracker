import test from "node:test"
import assert from "node:assert/strict"
import { checkMapping, decodeStatementCsv, parseStatementCsv, statementDate, statementRows, suggestMapping } from "../src/utils/importTransactions.js"
import { extractMerchant, transactionFields } from "../src/utils/statementMerchant.js"
import { parsePdfPages } from "../src/utils/statementPdf.js"
import { applyPayeeCategory, complete, flagNewMatches, payeeGroups, reviewRows, reviewedBatch, sumRupees } from "../src/utils/statementReview.js"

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

test("bank CSVs keep payment and balance directions separate across repeated headers and footers", () => {
  const header = ",Transaction Date,Value Date,Description,Chq /Ref No.,Amount,Dr / Cr,Balance,Dr / Cr,"
  const table = parseStatementCsv([
    "Statement for test user", "Account summary,INR", "Date,01-Mar-2025", header,
    "1,01-03-2025 13:00:45,02-03-2025,Uber,UPI-900000000001,35.50,DR,45000,CR,",
    header, "2,02-03-2025,03-03-2025,Salary,REF-900000000002,850,CR,45850,DR",
    "Closing Balance as on 02/03/2025 INR 45850", "Important notices",
  ].join("\r\n"))
  assert.deepEqual(table.headers.slice(-4), ["Dr / Cr","Balance","Dr / Cr [2]","Column 10"])
  const m = suggestMapping(table)
  assert.equal(m.direction, "Dr / Cr")
  assert.deepEqual(statementRows(table,m).map(r => [r.date,r.title,r.amount,r.type,r.id]), [
    ["2025-03-01","Uber","35.50","expense","UPI-900000000001"],
    ["2025-03-02","Salary","850","income","REF-900000000002"],
  ])
  const reordered = read("Date,Details,Balance,Dr/Cr,Amount,Dr/Cr\n1/2/25,Cafe,3000,CR,120,DR")
  assert.equal(reordered[0].type, "expense")
  assert.throws(() => read("Date,Details,Amount,Balance,Dr/Cr\n1/2/25,Cafe,120,3000,CR"), /Choose/)
})

test("Excel separator hints, UTF-16, empty labels and month-first dates are supported", () => {
  const text = 'sep=|\r\nTxn Dt|Memo|Amount|Type||\r\n12/31/2025|"Tea | snacks"|1,000.00|D||'
  const encoded = new Uint16Array([0xfeff,...Array.from(text, c => c.charCodeAt(0))])
  const table = parseStatementCsv(decodeStatementCsv(encoded.buffer))
  const mapping = suggestMapping(table)
  assert.equal(mapping.order, "mdy")
  assert.deepEqual(table.headers.slice(-2), ["Column 5","Column 6"])
  const [row] = statementRows(table, mapping)
  assert.deepEqual([row.date,row.amount,row.type], ["2025-12-31","1000.00","expense"])
  assert.throws(() => parseStatementCsv('Date,Details,Amount\n1/1/25,"Unclosed,100'), /incomplete/)
  assert.throws(() => parseStatementCsv("Date,Details,Amount\n1/1/25,Cafe,1,500"), /same columns/)
})

test("manual column selection in a headerless export keeps the first payment", () => {
  const table = parseStatementCsv("01/03/2025;Uber;-200\n02/03/2025;Details;-120")
  assert.ok(table.headerless)
  const mapping = { ...suggestMapping(table), title: "Column 2", amount: "Column 3", type: "signed" }
  assert.deepEqual(statementRows(table,mapping).map(r => [r.date,r.amount]), [["2025-03-01","200"],["2025-03-02","120"]])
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
  const headed = parsePdfPages([[item("Date",10,680),item("Description",130,680),item("Amount",340,680),...page]])
  assert.deepEqual(headed,table)
})

test("multi-page bank PDFs carry descriptions across pages and keep summaries out of the journal", () => {
  const x = [30,60,120,270,355,445,530]
  const line = (y,cells) => cells.map((s,i) => item(s,x[i],y))
  const head = line(710,["#","Date","Description","Chq/Ref. No.","Withdrawal (Dr.)","Deposit (Cr.)","Balance"])
  const page1 = [...head, item("- - Opening Balance - - -",30,690),
    ...line(650,["1","01 Mar 2025","UPI/DR/900000000001/","UPI-900000000001","55.00","","3000"]),
    item("Statement generated on 04 Mar 2025",30,12),item("Page 1 of 5",510,12)]
  const page2 = [...head,item("Uber",120,690),
    ...line(650,["2","02 Mar 2025","Salary","REF-900000000002","","100","3100"])]
  const page3 = [...line(650,["3","03 Mar 2025","Cafe","","75","","3025"]),item("Account Summary",50,620)]
  const pages = [page1,page2,page3,[item("End of Statement",50,710)],[item("Notes and legends",50,710)]]
  const table = parsePdfPages(pages)
  const rows = statementRows(table,suggestMapping(table))
  assert.deepEqual(rows.map(r => [r.title,r.amount,r.type]), [
    ["Uber","55.00","expense"],["Salary","100","income"],["Cafe","75","expense"],
  ])
  assert.throws(() => parsePdfPages([page1,[item("End of Statement",50,720),...page3]]), /layout/)
})

test("a scan in a mixed statement prevents preselection, even with confident predictions", () => {
  const page = [item("Date",10,700),item("Description",120,700),item("Amount",250,700),
    item("23 May 2025",10,650),item("Uber",120,650),item("-125",250,650)]
  const table = parsePdfPages([page,page.map(c => ({...c,scan:true}))])
  assert.equal(table.scanned,true)
  const rows = statementRows(table,suggestMapping(table))
  const ready = {ready:true,category:"Transport",status:"predicted",score:0.99}
  const draft = reviewRows(rows,{suggestions:[ready,ready],today:"2026-01-01",categories:{expense:["Transport"]}})
  assert.equal(draft.length,2)
  assert.ok(draft.every(r => !r.selected && r.reasons.some(s => s.includes("Scanned PDF"))))
  assert.equal(payeeGroups(draft).length,2)
})

test("one explicit payee decision can cover repeated payments across pages while preserving every reference", async () => {
  const csv = ["Date,Description,Amount,Reference No",
    "01/03/25,Example Kiosk,-12.75,TX-900000000001",
    "02/03/25,Example Kiosk East,-17.25,TX-900000000002",
    "03/03/25,EXAMPLE   KIOSK,-50.50,TX-900000000003",
    "03/03/25,Example Kiosk,50.50,TX-900000000004"]
  const rows = read(csv.join("\n"))
  const preview = { today:"2025-04-01", categories:{expense:["Food"], income:["Other"]},
    suggestions:rows.map(() => ({ready:false,category:"",status:"needs_review"})) }
  const draft = reviewRows(rows,preview)
  const groups = payeeGroups(draft)
  assert.deepEqual(groups.map(g => g.map(r => r.index)),[[0,2],[1],[3]])
  assert.equal(applyPayeeCategory(draft,groups[0],preview,"Other"),draft)
  assert.equal(applyPayeeCategory(draft,[...groups[0],draft[1]],preview,"Food"),draft)
  const included = applyPayeeCategory(draft,groups[0],preview,"Food",true)
  assert.deepEqual(included.map(r => r.selected),[true,false,true,false])
  assert.equal(sumRupees(included,"expense"),"₹63.25")
  assert.deepEqual(included.map(r => r.beforePayee || r),draft)
  const batch = await reviewedBatch(included,preview)
  assert.equal(batch.entries.length,2)
  assert.ok(batch.entries.every(e => e.remember && !e.acceptDuplicate && e.category === "Food"))
  assert.notEqual(batch.entries[0].transaction.reference,batch.entries[1].transaction.reference)
  const changed = flagNewMatches(included,[{duplicate:"Matched"},{duplicate:""}])
  assert.equal(changed[0].beforePayee,undefined)
  assert.equal(changed[0].selected,false)
  assert.ok(changed[2].selected)
  const edited = draft.map(r => r.index === 2 ? {...r,individual:true} : r)
  assert.equal(payeeGroups(edited).length,4)
  assert.equal(applyPayeeCategory(edited,groups[0],preview,"Food"),edited)
})

test("risk flags and edited, remembered or generic entries never enter bulk categorization", () => {
  const rows = read("Date,Description,Amount\n"+"01/02/25,Sample Shop,-20\n".repeat(9)+"01/02/25,WEB UPI,-70\n".repeat(2))
  const suggestions = rows.map(() => ({ready:false,category:"",status:"needs_review"}))
  suggestions[0] = {ready:true,category:"Food",status:"remembered"}
  suggestions[1].duplicate = "Same reference"
  suggestions[2].reversal = "Opposite payment"
  rows[3].reasons.push("Check payment status")
  rows[4].reasons.push("Scanned PDF · Check every field")
  rows[5].date = "2030-01-01"
  rows[6].transfer = "Possible refund"
  rows[7].reasons.push("Check transfer recipient")
  rows[8].reasons.push("Check transfer recipient")
  const preview = {suggestions,today:"2026-01-01",categories:{expense:["Food"]}}
  const draft = reviewRows(rows,preview)
  const groups = payeeGroups(draft)
  assert.equal(groups.length,10)
  assert.ok(groups[7].every(r => r.inspectTransfers && !r.categoryOnly))
  assert.equal(applyPayeeCategory(draft,groups[7],preview,"Food"),draft)
  assert.deepEqual(draft.filter(r => r.selected).map(r => r.index),[0])
})
