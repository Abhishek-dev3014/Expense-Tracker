import test from "node:test"
import assert from "node:assert/strict"
import { confirmation, requestQuickAdd, reviewSummary } from "../src/utils/quickAdd.js"

const today = "2026-03-01"
const tea = { title: "Tea", amount: "25.10", category: "Food", date: today }
const row = (values) => ({ ...tea, ...values })
const preview = {
  requestId: "batch-1",
  today,
  categories: ["Food"],
  expenses: [tea],
}

test("sums integer paise with Indian grouping and flags repeat purchases without removing them", () => {
  const result = reviewSummary(
    [tea, row({ title: " tea ", amount: "25.1" }), row({ title: "Rent", amount: "100000.01" })],
    today,
  )
  assert.equal(result.total, "₹1,00,050.21")
  assert.equal(result.duplicate, true)
  assert.equal(result.issue, "")
  assert.equal(reviewSummary([tea, row({ date: "2026-02-28" })], today).duplicate, false)
})

test("requires descriptions, unambiguous dates, and valid amounts without rounding", () => {
  for (const amount of ["", "0", "00.00", "-1", "1e3", "5.005", "1000000000000"]) {
    const result = reviewSummary([row({ amount })], today)
    assert.ok(result.issue)
    assert.equal(result.total, "—")
  }
  assert.ok(reviewSummary([row({ title: " " })], today).issue)
  assert.ok(reviewSummary([row({ date: "2026-03-02" })], today).issue)
  assert.equal(reviewSummary([row({ date: null })], today).missingDate, true)
})

test("sends only the reviewed fields and preserves the original request ID", () => {
  const body = confirmation(preview.requestId, [
    row({ title: " Tea ", categoryStatus: "predicted", type: "income", key: 3, user: "someone" }),
  ])
  assert.deepEqual(body, { requestId: "batch-1", expenses: [tea] })
})

test("preview is a single authenticated, cancelable POST", async (t) => {
  const { signal } = new AbortController()
  let calls = 0
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls++
    assert.match(url, /\/api\/transactions\/quick-add\/preview$/)
    assert.equal(options.headers.Authorization, "Bearer test-token")
    assert.deepEqual(JSON.parse(options.body), { text: "Tea 25.10" })
    assert.equal(options.signal, signal)
    assert.equal(options.method, "POST")
    return Response.json(preview)
  })
  const result = await requestQuickAdd("preview", { text: "Tea 25.10" }, "test-token", signal)
  assert.deepEqual(result, preview)
  assert.equal(calls, 1)
})

test("rejects malformed preview rows and allows an unresolved date", async (t) => {
  const responses = [
    [null],
    [row({ amount: 25 })],
    [row({ category: "Unknown" })],
    [row({ date: null })],
  ]
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...preview, expenses: responses.shift() }),
  )
  for (let i = 0; i < 3; i++)
    await assert.rejects(requestQuickAdd("preview", {}, "token"), /read the preview/)
  const result = await requestQuickAdd("preview", {}, "token")
  assert.equal(result.expenses[0].date, null)
})

test("does not acknowledge a different batch, a partial save or a proxy page", async (t) => {
  const batch = confirmation(preview.requestId, [tea])
  const confirmed = { requestId: preview.requestId, count: 1 }
  const responses = [
    Response.json({ ...confirmed, requestId: "another" }),
    Response.json({ ...confirmed, count: 0 }),
    new Response("<html>error</html>"),
    Response.json(confirmed),
  ]
  t.mock.method(globalThis, "fetch", async () => responses.shift())
  for (let i = 0; i < 3; i++)
    await assert.rejects(requestQuickAdd("confirm", batch, "token"), /Incomplete save/)
  assert.deepEqual(await requestQuickAdd("confirm", batch, "token"), confirmed)
})

test("keeps parser errors actionable and distinguishes unavailable deployments", async (t) => {
  const responses = [
    Response.json({ message: "Check expense 2." }, { status: 400 }),
    new Response("Not found", { status: 404 }),
    new Response("Unauthorized", { status: 401 }),
  ]
  t.mock.method(globalThis, "fetch", async () => responses.shift())
  for (const message of [/Check expense 2/, /needs to be updated/, /sign in again/])
    await assert.rejects(requestQuickAdd("preview", {}, "token"), message)
})
