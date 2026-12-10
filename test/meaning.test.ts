import assert from "node:assert/strict"
import test from "node:test"
import { contentStems, coverage, negationCount, novelty, preservesMeaning } from "../src/meaning.ts"

test("content stems skip filler, hype and stop words", () => {
  const stems = contentStems("привет, сделай очень крутой сайт для магазина")
  assert.ok(stems.has("сдела"))
  assert.ok(stems.has("магаз"))
  assert.ok(!stems.has("приве"))
  assert.ok(!stems.has("круто"))
})

test("coverage tolerates changed word forms", () => {
  assert.equal(coverage("покажи таблицу", "Показать таблицу"), 1)
  assert.ok(coverage("сравни два тарифа и покажи таблицу", "Сравни тарифы") < 1)
})

test("novelty measures words that the original never had", () => {
  assert.equal(novelty("Fix the bug", ["fix the bug please"]), 0)
  assert.ok(novelty("Fix the bug and migrate the database", ["fix the bug"]) > 0.4)
})

test("meaning is lost when a negation or prohibition disappears", () => {
  const original = "fix the bug, don't change the public API"
  assert.equal(negationCount(original), 1)
  assert.equal(
    preservesMeaning(original, "Fix the bug. Do not change the public API", { minCoverage: 0.7 }),
    true,
  )
  assert.equal(preservesMeaning(original, "Fix the bug and change the public API", { minCoverage: 0.7 }), false)
  assert.equal(
    preservesMeaning(original, "Fix the bug, not the API", {
      minCoverage: 0.5,
      prohibitions: ["Don't change the public API"],
    }),
    false,
  )
})
