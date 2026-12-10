import assert from "node:assert/strict"
import test from "node:test"
import { KEEP_CONTENT_RATIO, keepsContent } from "../src/validate.ts"

test("keepsContent allows concise paraphrases", () => {
  const original = "a".repeat(100)
  const concise = "b".repeat(Math.ceil(100 * (KEEP_CONTENT_RATIO + 0.01)))
  assert.equal(keepsContent(original, concise), true)
})

test("keepsContent rejects rewritten text that is too short", () => {
  const original = "a".repeat(100)
  const short = "b".repeat(Math.floor(100 * (KEEP_CONTENT_RATIO - 0.01)))
  assert.equal(keepsContent(original, short), false)
})
