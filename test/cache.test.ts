import assert from "node:assert/strict"
import test from "node:test"
import { createRefinementCache, refinementKey } from "../src/cache.ts"
import { resolveOptions } from "../src/options.ts"

const refinement = (text: string) => ({ text, offsets: [] })

test("the cache returns stored refinements", () => {
  const cache = createRefinementCache()
  cache.set("a", refinement("A"))
  assert.equal(cache.get("a")?.text, "A")
  assert.equal(cache.get("missing"), undefined)
})

test("the cache evicts the least recently used entry", () => {
  const cache = createRefinementCache(2)
  cache.set("a", refinement("A"))
  cache.set("b", refinement("B"))
  cache.get("a")
  cache.set("c", refinement("C"))

  assert.equal(cache.get("b"), undefined)
  assert.equal(cache.get("a")?.text, "A")
  assert.equal(cache.get("c")?.text, "C")
})

test("cache keys depend on session, mode and model", () => {
  const math = resolveOptions({ mode: "math" })
  const llm = resolveOptions({ mode: "llm", model: { providerID: "p", id: "m" } })
  const variant = resolveOptions({ mode: "llm", model: { providerID: "p", id: "m", variant: "fast" } })

  assert.notEqual(refinementKey("s1", "text", math), refinementKey("s2", "text", math))
  assert.notEqual(refinementKey("s1", "text", math), refinementKey("s1", "text", llm))
  assert.notEqual(refinementKey("s1", "text", llm), refinementKey("s1", "text", variant))
  assert.equal(refinementKey("s1", "text", llm), refinementKey("s1", "text", llm))
})
