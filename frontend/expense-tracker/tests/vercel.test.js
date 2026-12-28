import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

test("Vercel forwards API paths to FinTrack Production before the React fallback", () => {
  const { rewrites } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"))
  const api = rewrites.findIndex((rule) => rule.source === "/api/:path*")
  const fallback = rewrites.findIndex((rule) => rule.source === "/(.*)")
  assert.ok(api >= 0 && api < fallback)
  assert.equal(rewrites[api].destination, "https://fintrack-api-50046950484.catalystappsail.in/api/:path*")
})
