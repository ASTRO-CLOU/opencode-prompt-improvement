import assert from "node:assert/strict"
import test from "node:test"
import { createPromptBudget } from "../src/budget.ts"

function createStorage(initial?: Record<string, unknown>) {
  const values = new Map<string, unknown>()
  if (initial !== undefined) {
    for (const [key, value] of Object.entries(initial)) values.set(key, value)
  }
  return {
    values,
    async get(key: string) {
      return values.get(key)
    },
    async set(key: string, value: unknown) {
      values.set(key, value)
    },
    async remove(key: string) {
      values.delete(key)
    },
  }
}

const model = { providerID: "test", id: "cheap" }

test("free usage errors start a cooldown", async () => {
  const storage = createStorage()
  const budget = createPromptBudget(storage)

  await budget.recordFailure(new Error("Free usage limit reached"))
  const decision = await budget.prepare("some prompt", model)

  assert.equal(decision.kind, "skip")
  assert.match(decision.reason ?? "", /cooldown/)
})

test("unknown errors do not start a cooldown", async () => {
  const storage = createStorage()
  const budget = createPromptBudget(storage)

  await budget.recordFailure(new Error("network down"))
  const decision = await budget.prepare("some prompt", model)

  assert.equal(decision.kind, "run")
})

test("status reports cooldown", async () => {
  const storage = createStorage({
    "opencode-prompt-improvement.budget": { cooldownUntil: Date.now() + 60_000 },
  })
  const budget = createPromptBudget(storage)

  assert.match((await budget.status()).summary, /paused \d+m/)
})

test("reset clears the cooldown", async () => {
  const storage = createStorage({
    "opencode-prompt-improvement.budget": { cooldownUntil: Date.now() + 60_000 },
  })
  const budget = createPromptBudget(storage)

  await budget.reset()

  assert.equal((await budget.prepare("some prompt", model)).kind, "run")
})
