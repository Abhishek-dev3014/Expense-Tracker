import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { defaultCategories } from "../src/utils/categories.js"

test("every ML prediction can be selected in expense forms and filters", () => {
  const path = new URL("../../../ml-service/model_artifacts/metadata.json", import.meta.url)
  const { categories } = JSON.parse(readFileSync(path, "utf8"))
  assert.deepEqual([...defaultCategories.expense].sort(), [...categories, "Other"].sort())
  assert.deepEqual(defaultCategories.income, ["Salary", "Freelance", "Business", "Investment", "Other"])
})
