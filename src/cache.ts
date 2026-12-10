import type { Refinement, RefineOptions } from "./types.ts"

const DEFAULT_CAPACITY = 50

export interface RefinementCache {
  get(key: string): Refinement | undefined
  set(key: string, value: Refinement): void
}

export function refinementKey(sessionID: string, text: string, options: RefineOptions): string {
  const model = options.model
  const modelKey = model === undefined ? "" : `${model.providerID}/${model.id}#${model.variant ?? ""}`
  return [sessionID, options.mode, modelKey, options.maxGrowth, text].join("\u0000")
}

export function createRefinementCache(capacity = DEFAULT_CAPACITY): RefinementCache {
  const limit = Math.max(1, Math.floor(capacity))
  const entries = new Map<string, Refinement>()

  return {
    get(key) {
      const value = entries.get(key)
      if (value === undefined) return undefined
      entries.delete(key)
      entries.set(key, value)
      return value
    },
    set(key, value) {
      entries.delete(key)
      entries.set(key, value)
      while (entries.size > limit) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        entries.delete(oldest)
      }
    },
  }
}
