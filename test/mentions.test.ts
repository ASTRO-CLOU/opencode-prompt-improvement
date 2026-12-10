import assert from "node:assert/strict"
import test from "node:test"
import { remapMentions } from "../src/mentions.ts"
import { normalizeText } from "../src/normalize.ts"

test("remaps an attachment mention after normalization", () => {
  const original = "check @a.ts   now"
  const refinement = normalizeText(original)
  const mapped = remapMentions([{ mention: { start: 6, end: 11, text: "@a.ts" } }], refinement)

  assert.deepEqual(mapped, [{ start: 6, end: 11, text: "@a.ts" }])
})

test("refuses to continue when a mention no longer matches", () => {
  const refinement = normalizeText("check @a.ts   now")
  const mapped = remapMentions([{ mention: { start: 6, end: 11, text: "@b.ts" } }], refinement)
  assert.equal(mapped, undefined)
})

test("relocates mentions after a rewrite that moves them", () => {
  const original = "check @a.ts and @b.ts"
  const refinement = {
    text: "Task:\n1. Check @a.ts\n2. Check @b.ts",
    offsets: Array.from({ length: original.length + 1 }, (_, index) => index),
  }
  const mapped = remapMentions(
    [{ mention: { start: 6, end: 11, text: "@a.ts" } }, { mention: { start: 16, end: 21, text: "@b.ts" } }],
    refinement,
  )

  assert.deepEqual(mapped, [
    { start: 15, end: 20, text: "@a.ts" },
    { start: 30, end: 35, text: "@b.ts" },
  ])
})

test("does not relocate a mention into a longer word", () => {
  const refinement = { text: "Check @a.tsx", offsets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }
  const mapped = remapMentions([{ mention: { start: 6, end: 11, text: "@a.ts" } }], refinement)
  assert.equal(mapped, undefined)
})
