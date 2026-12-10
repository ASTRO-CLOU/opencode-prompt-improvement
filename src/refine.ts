import { refineWithModel, type LlmMode } from "./llm.ts"
import { normalizeText } from "./normalize.ts"
import { buildStructuredPrompt, type StructuredPrompt } from "./structure.ts"
import { isAcceptable, isChunkAcceptable, isFaithfulRewrite, isSafeRewrite } from "./validate.ts"
import type { GenerateTextFn, ModelRef, Refinement, RefineOptions } from "./types.ts"

const MAX_POLISH_CHUNKS = 8
const MIN_POLISH_CHUNK_CHARS = 700
const MAX_POLISH_CHUNK_CHARS = 1400
const MIN_CHUNK_TO_SEND = 120
const POLISH_CONCURRENCY = 3
const MIN_CALL_BUDGET_MS = 1500

interface Segment {
  text: string
  polish: boolean
}

interface PolishJob {
  chunk: string
  slot: number
}

interface ChunkEdges {
  lead: string
  core: string
  tail: string
}

type ChunkResult = { ok: true; text: string } | { ok: false; error: unknown }

export interface RefineExtras {
  loadContext?: () => Promise<string | undefined>
}

function hasStructuredLines(text: string): boolean {
  let count = 0

  for (const line of text.split("\n")) {
    if (/^[ \t]*(?:[-+*]|\d+\.)[ \t]/.test(line) || /^#{1,6}[ \t]/.test(line)) count++
    if (count >= 3) return true
  }

  return false
}

export function shouldSkip(text: string, options: RefineOptions, force = false): boolean {
  if (text.length === 0 || text.trim().length === 0) return true
  if (force) return false
  if (options.skipCommands && /^\/[A-Za-z][\w-]*(?:[ \t]|$)/.test(text.trimStart())) return true
  if (text.trimStart().startsWith("*")) return true
  if (options.skipDetailed) {
    if (text.length > options.detailedThreshold) return true
    if (hasStructuredLines(text)) return true
  }
  return false
}

function identityOffsets(length: number): number[] {
  return Array.from({ length: length + 1 }, (_, index) => index)
}

function splitByFences(text: string): Segment[] {
  const segments: Segment[] = []
  let plainStart = 0
  let position = 0
  let fenceStart = -1
  let marker: string | undefined

  while (position < text.length) {
    const lineEnd = text.indexOf("\n", position)
    const stop = lineEnd === -1 ? text.length : lineEnd
    const end = lineEnd === -1 ? text.length : lineEnd + 1
    const trimmed = text.slice(position, stop).trimStart()

    if (marker === undefined) {
      const match = /^(`{3,}|~{3,})/.exec(trimmed)
      if (match !== null) {
        if (position > plainStart) {
          segments.push({ text: text.slice(plainStart, position), polish: true })
        }
        fenceStart = position
        marker = match[1]?.[0]
      }
    } else if (trimmed.startsWith(marker.repeat(3))) {
      segments.push({ text: text.slice(fenceStart, end), polish: false })
      plainStart = end
      marker = undefined
    }

    position = end
  }

  if (marker !== undefined) {
    segments.push({ text: text.slice(fenceStart), polish: false })
    plainStart = text.length
  }
  if (plainStart < text.length) {
    segments.push({ text: text.slice(plainStart), polish: true })
  }
  if (segments.length === 0) segments.push({ text, polish: true })

  return segments
}

function splitOn(text: string, pattern: RegExp): string[] {
  const parts: string[] = []
  let last = 0

  for (const match of text.matchAll(pattern)) {
    const end = (match.index ?? 0) + match[0].length
    if (end <= last) continue
    parts.push(text.slice(last, end))
    last = end
  }
  if (last < text.length) parts.push(text.slice(last))

  return parts
}

function splitUnits(text: string, limit: number): string[] {
  if (text.length <= limit) return [text]

  const splitters: readonly ((value: string) => string[])[] = [
    (value) => splitOn(value, /\n{2,}/gu),
    (value) => splitOn(value, /\n/gu),
    (value) => splitOn(value, /[.!?…]\s+/gu),
  ]

  for (const splitter of splitters) {
    const parts = splitter(text)
    if (parts.length > 1) return parts.flatMap((part) => splitUnits(part, limit))
  }

  const units: string[] = []
  for (let index = 0; index < text.length; index += limit) {
    units.push(text.slice(index, index + limit))
  }
  return units
}

function packChunks(units: readonly string[], limit: number): string[] {
  const chunks: string[] = []
  let current = ""

  for (const unit of units) {
    if (current.length > 0 && current.length + unit.length > limit) {
      chunks.push(current)
      current = ""
    }
    current += unit
  }
  if (current.length > 0) chunks.push(current)

  return chunks
}

function polishChunkLimit(length: number): number {
  const byCount = Math.ceil(length / MAX_POLISH_CHUNKS)
  return Math.max(MIN_POLISH_CHUNK_CHARS, Math.min(MAX_POLISH_CHUNK_CHARS, byCount))
}

function splitEdges(text: string): ChunkEdges {
  const lead = /^\s*/u.exec(text)?.[0] ?? ""
  const rest = text.slice(lead.length)
  const tail = /\s*$/u.exec(rest)?.[0] ?? ""
  return { lead, core: rest.slice(0, rest.length - tail.length), tail }
}

async function mapLimited<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<ChunkResult>,
): Promise<ChunkResult[]> {
  const results: ChunkResult[] = new Array<ChunkResult>(items.length)
  let cursor = 0

  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      const item = items[index]
      if (item === undefined) continue
      results[index] = await worker(item)
    }
  })
  await Promise.all(runners)

  return results
}

async function polishText(
  text: string,
  options: RefineOptions,
  model: ModelRef,
  generate: GenerateTextFn,
  onError?: (error: unknown) => Promise<void> | void,
): Promise<string | undefined> {
  const limit = polishChunkLimit(text.length)
  const parts: string[] = []
  const jobs: PolishJob[] = []

  for (const segment of splitByFences(text)) {
    if (!segment.polish) {
      parts.push(segment.text)
      continue
    }
    for (const chunk of packChunks(splitUnits(segment.text, limit), limit)) {
      parts.push(chunk)
      if (splitEdges(chunk).core.length >= MIN_CHUNK_TO_SEND && jobs.length < MAX_POLISH_CHUNKS) {
        jobs.push({ chunk, slot: parts.length - 1 })
      }
    }
  }
  if (jobs.length === 0) return undefined

  const deadline = Date.now() + options.llmTimeoutMs
  let firstError: unknown

  const results = await mapLimited(jobs, POLISH_CONCURRENCY, async (job) => {
    const remaining = deadline - Date.now()
    if (remaining < MIN_CALL_BUDGET_MS) return { ok: false, error: undefined }

    const edges = splitEdges(job.chunk)

    try {
      const generated = await refineWithModel(generate, edges.core, model, remaining, {
        mode: "polish",
      })
      if (generated === undefined) return { ok: false, error: undefined }
      const candidate = normalizeText(generated).text
      if (!isChunkAcceptable(edges.core, candidate)) return { ok: false, error: undefined }
      return { ok: true, text: `${edges.lead}${candidate}${edges.tail}` }
    } catch (error) {
      if (firstError === undefined) firstError = error
      return { ok: false, error }
    }
  })

  if (firstError !== undefined) await onError?.(firstError)

  let improved = false
  results.forEach((result, index) => {
    if (!result.ok) return
    const job = jobs[index]
    if (job === undefined) return
    parts[job.slot] = result.text
    improved = true
  })

  return improved ? parts.join("") : undefined
}

async function loadContext(extras: RefineExtras): Promise<string | undefined> {
  if (extras.loadContext === undefined) return undefined
  try {
    const context = await extras.loadContext()
    return context === undefined || context.trim().length === 0 ? undefined : context
  } catch {
    return undefined
  }
}

interface RewriteInput {
  draft: StructuredPrompt | undefined
  extras: RefineExtras
  onError: ((error: unknown) => Promise<void> | void) | undefined
}

async function rewriteBrief(
  text: string,
  options: RefineOptions,
  model: ModelRef,
  generate: GenerateTextFn,
  input: RewriteInput,
): Promise<string | undefined> {
  const context = await loadContext(input.extras)
  const generated = await refineWithModel(generate, text, model, options.llmTimeoutMs, {
    mode: "brief",
    context,
    draft: input.draft,
  })
  if (generated === undefined) return undefined
  const polished = normalizeText(generated).text
  return isFaithfulRewrite(text, polished, options, input.draft) ? polished : undefined
}

async function rewriteLong(
  text: string,
  options: RefineOptions,
  model: ModelRef,
  generate: GenerateTextFn,
  input: RewriteInput,
): Promise<string | undefined> {
  const polished = await polishText(text, options, model, generate, input.onError)
  if (polished === undefined) return undefined
  const normalized = normalizeText(polished).text
  return normalized !== text && isSafeRewrite(text, normalized, options) ? normalized : undefined
}

async function rewriteWithModel(
  text: string,
  options: RefineOptions,
  model: ModelRef,
  generate: GenerateTextFn,
  input: RewriteInput,
): Promise<string | undefined> {
  const mode: LlmMode = text.length > options.detailedThreshold ? "polish" : "brief"
  try {
    return mode === "brief"
      ? await rewriteBrief(text, options, model, generate, input)
      : await rewriteLong(text, options, model, generate, input)
  } catch (error) {
    await input.onError?.(error)
    return undefined
  }
}

export async function refinePrompt(
  text: string,
  options: RefineOptions,
  generate?: GenerateTextFn,
  allowLlm = true,
  onError?: (error: unknown) => Promise<void> | void,
  force = false,
  extras: RefineExtras = {},
): Promise<Refinement | undefined> {
  if (shouldSkip(text, options, force)) return undefined

  const deterministic = normalizeText(text)
  const draft =
    options.mode === "deterministic"
      ? undefined
      : buildStructuredPrompt(deterministic.text, options.maxGrowth)

  const rewritten =
    options.mode === "llm" && allowLlm && options.model && generate
      ? await rewriteWithModel(deterministic.text, options, options.model, generate, {
          draft,
          extras,
          onError,
        })
      : undefined

  const improved = rewritten ?? draft?.text
  if (improved !== undefined && improved !== text) {
    return { text: improved, offsets: identityOffsets(text.length) }
  }

  if (deterministic.text === text || !isAcceptable(text, deterministic.text, options)) {
    return undefined
  }
  return deterministic
}
