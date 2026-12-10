import { stripListMarkers } from "./analyze.ts"
import { anchorsPreserved, noNewAnchors } from "./anchors.ts"
import { headingsFor } from "./language.ts"
import { DETAIL_HEADINGS, QUALITY_LINE } from "./lexicon.ts"
import { novelty, preservesMeaning } from "./meaning.ts"
import type { StructuredPrompt } from "./structure.ts"
import type { RefineOptions } from "./types.ts"

export const KEEP_CONTENT_RATIO = 0.7
export const CHUNK_MIN_RATIO = 0.8
export const CHUNK_MAX_RATIO = 1.12
export const LLM_MIN_COVERAGE = 0.7
export const LLM_MAX_NOVELTY = 0.4

const SERVICE_TAG_NAMES = new Set([
  "task",
  "rules",
  "success_criteria",
  "output_format",
  "examples",
  "session_notes",
  "user_prompt",
  "context",
  "constraints",
  "input",
  "output",
  "answer",
])
const SERVICE_TAG_PATTERN = /<\/?([A-Za-z][\w-]*)\b[^>]*>/gu

function collectServiceTags(text: string): Set<string> {
  const tags = new Set<string>()
  for (const match of text.matchAll(SERVICE_TAG_PATTERN)) {
    const name = match[1]?.toLowerCase()
    if (name !== undefined && SERVICE_TAG_NAMES.has(name)) tags.add(name)
  }
  return tags
}

export function noNewServiceTags(original: string, candidate: string): boolean {
  const originalTags = collectServiceTags(original)
  for (const name of collectServiceTags(candidate)) {
    if (!originalTags.has(name)) return false
  }
  return true
}

export function isAcceptable(
  original: string,
  candidate: string,
  options: RefineOptions,
): boolean {
  if (candidate.length === 0) return false
  if (candidate.length > original.length * (1 + options.maxGrowth)) return false
  return anchorsPreserved(original, candidate)
}

export function isSafeRewrite(
  original: string,
  candidate: string,
  options: RefineOptions,
): boolean {
  return (
    isAcceptable(original, candidate, options) &&
    noNewAnchors(original, candidate) &&
    noNewServiceTags(original, candidate)
  )
}

export function keepsContent(original: string, candidate: string): boolean {
  return candidate.length >= original.length * KEEP_CONTENT_RATIO
}

function serviceVocabulary(draft: StructuredPrompt | undefined): string[] {
  const headings = Object.values(headingsFor(draft?.analysis.language ?? "en"))
  const details = Object.values(DETAIL_HEADINGS).flat()
  return [...headings, ...details, ...QUALITY_LINE]
}

export function isFaithfulRewrite(
  original: string,
  candidate: string,
  options: RefineOptions,
  draft?: StructuredPrompt,
): boolean {
  if (candidate.trim().length === 0) return false
  const baseLength = Math.max(original.length, draft?.text.length ?? 0)
  if (candidate.length > baseLength * (1 + options.maxGrowth)) return false

  const plainOriginal = stripListMarkers(original)
  const plainCandidate = stripListMarkers(candidate)
  if (!anchorsPreserved(plainOriginal, plainCandidate)) return false
  if (!noNewAnchors(plainOriginal, plainCandidate)) return false
  if (!noNewServiceTags(original, candidate)) return false

  const prohibitions = draft?.analysis.clauses
    .filter((clause) => clause.kind === "prohibition")
    .map((clause) => clause.text)
  const meaningCheck = prohibitions === undefined
    ? { minCoverage: LLM_MIN_COVERAGE }
    : { minCoverage: LLM_MIN_COVERAGE, prohibitions }
  if (!preservesMeaning(original, candidate, meaningCheck)) return false

  const allowed = [original, ...(draft ? [draft.text] : []), ...serviceVocabulary(draft)]
  return novelty(candidate, allowed) <= LLM_MAX_NOVELTY
}

export function isChunkAcceptable(original: string, candidate: string): boolean {
  if (candidate.trim().length === 0) return false
  if (original.length === 0) return false
  const ratio = candidate.length / original.length
  if (ratio < CHUNK_MIN_RATIO || ratio > CHUNK_MAX_RATIO) return false
  return (
    anchorsPreserved(original, candidate) &&
    noNewAnchors(original, candidate) &&
    noNewServiceTags(original, candidate)
  )
}
