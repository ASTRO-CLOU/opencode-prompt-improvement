import assert from "node:assert/strict"
import test from "node:test"
import { compactContext, CONTEXT_CHAR_BUDGET } from "../src/context-compact.ts"

test("compact context ignores empty input", () => {
  assert.equal(compactContext(undefined), undefined)
  assert.equal(compactContext("   \n\n  "), undefined)
})

test("compact context normalizes whitespace and removes duplicates", () => {
  const result = compactContext("User   said  hello\n\nUser said hello\nAssistant replied")
  assert.equal(result, "User said hello\nAssistant replied")
})

test("compact context keeps the latest lines within budget", () => {
  const lines = Array.from({ length: 20 }, (_, index) => `Line ${String(index)} with details`)
  const result = compactContext(lines.join("\n"), 120)
  assert.ok(result !== undefined)
  assert.ok(result.length <= 120)
  assert.match(result, /Line 19 with details/u)
  assert.doesNotMatch(result, /Line 0 with details/u)
})

test("compact context truncates a single oversized line", () => {
  const result = compactContext("x".repeat(500), 80)
  assert.ok(result !== undefined)
  assert.ok(result.length <= 80)
  assert.ok(result.endsWith("…"))
})

test("compact context uses a conservative default budget", () => {
  const result = compactContext("y".repeat(CONTEXT_CHAR_BUDGET * 2))
  assert.ok(result !== undefined)
  assert.ok(result.length <= CONTEXT_CHAR_BUDGET)
})
