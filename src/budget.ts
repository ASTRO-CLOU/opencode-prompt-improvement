import type { ModelRef, StorageLike } from "./types.ts"

const STATE_KEY = "opencode-prompt-improvement.budget"
const COOLDOWN_MS = 6 * 60 * 60 * 1000

interface BudgetState {
  cooldownUntil: number
}

export type BudgetDecision = { kind: "run" } | { kind: "skip"; reason: string }

export interface BudgetStatus {
  summary: string
}

export interface PromptBudget {
  prepare(prompt: string, model: ModelRef): Promise<BudgetDecision>
  recordSuccess(prompt: string, model: ModelRef, text: string): Promise<void>
  recordFailure(error: unknown): Promise<void>
  status(): Promise<BudgetStatus>
  reset(): Promise<void>
}

function emptyState(): BudgetState {
  return { cooldownUntil: 0 }
}

function parseState(raw: unknown): BudgetState {
  if (typeof raw !== "object" || raw === null) return emptyState()
  const record = raw as { cooldownUntil?: unknown }
  return {
    cooldownUntil: typeof record.cooldownUntil === "number" ? record.cooldownUntil : 0,
  }
}

function quotaReason(error: unknown): string | undefined {
  if (error === null || error === undefined) return undefined
  const record = error as { message?: unknown; _tag?: unknown; reason?: unknown }
  const values = [record.message, record._tag, record.reason]
  for (const value of values) {
    if (typeof value !== "string") continue
    const text = value.toLowerCase()
    if (
      text.includes("free usage limit") ||
      text.includes("rate_limit") ||
      text.includes("ratelimit") ||
      text.includes("quota") ||
      text.includes("too many requests")
    ) {
      return value
    }
  }
  return undefined
}

export function createPromptBudget(storage: StorageLike): PromptBudget {
  const read = async (): Promise<BudgetState> => parseState(await storage.get(STATE_KEY))
  const write = async (state: BudgetState): Promise<void> => {
    await storage.set(STATE_KEY, state)
  }

  return {
    async prepare() {
      const state = await read()
      if (state.cooldownUntil > Date.now()) {
        return { kind: "skip", reason: `cooldown until ${new Date(state.cooldownUntil).toISOString()}` }
      }
      return { kind: "run" }
    },
    async recordSuccess() {},
    async recordFailure(error) {
      if (quotaReason(error) === undefined) return
      const state = await read()
      state.cooldownUntil = Date.now() + COOLDOWN_MS
      await write(state)
    },
    async status() {
      const state = await read()
      const remaining = state.cooldownUntil - Date.now()
      return {
        summary: remaining > 0 ? `paused ${Math.ceil(remaining / 60000)}m` : "ready",
      }
    },
    async reset() {
      if (storage.remove !== undefined) await storage.remove(STATE_KEY)
      else await write(emptyState())
    },
  }
}
