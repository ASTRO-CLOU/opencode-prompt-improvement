import {
  DIMINUTIVES,
  FLATTERY_PATTERN,
  GREETING_PATTERN,
  HYPE_PATTERN,
  INTENSIFIER_PATTERN,
  NEGATION_TOKEN,
  POLITENESS_PATTERN,
  STOP_WORDS,
} from "./lexicon.ts"

const STEM_LENGTH = 5
const ROOT_LENGTH = 4
const CONTENT_WORD = /\p{L}{3,}/gu
const NOISE_PATTERNS = [GREETING_PATTERN, POLITENESS_PATTERN, FLATTERY_PATTERN, INTENSIFIER_PATTERN, HYPE_PATTERN]
const SERVICE_WORDS = new Set(
  `кто роль задача важно представь выступи роли будь нужно надо необходимо хочу хотелось требуется также потом
  затем плюс ещё еще role who task important act imagine need want also then plus`
    .split(/\s+/u)
    .filter(Boolean),
)

export interface MeaningCheck {
  minCoverage: number
  prohibitions?: readonly string[]
}

export function contentStems(text: string): Set<string> {
  let cleaned = text.toLowerCase()
  for (const [pattern, replacement] of DIMINUTIVES) cleaned = cleaned.replace(pattern, replacement)
  for (const pattern of NOISE_PATTERNS) cleaned = cleaned.replace(pattern, " ")

  const stems = new Set<string>()
  for (const match of cleaned.matchAll(CONTENT_WORD)) {
    const word = match[0].replace(/ё/gu, "е")
    if (STOP_WORDS.has(word) || SERVICE_WORDS.has(word)) continue
    stems.add(word.slice(0, STEM_LENGTH))
  }
  return stems
}

function rootsOf(stems: Iterable<string>): Set<string> {
  const roots = new Set<string>()
  for (const stem of stems) roots.add(stem.slice(0, ROOT_LENGTH))
  return roots
}

function hasStem(stems: Set<string>, roots: Set<string>, stem: string): boolean {
  return stems.has(stem) || roots.has(stem.slice(0, ROOT_LENGTH))
}

export function coverage(original: string, candidate: string): number {
  const source = contentStems(original)
  if (source.size === 0) return 1
  const target = contentStems(candidate)
  const roots = rootsOf(target)
  let kept = 0
  for (const stem of source) {
    if (hasStem(target, roots, stem)) kept += 1
  }
  return kept / source.size
}

export function novelty(candidate: string, allowedTexts: readonly string[]): number {
  const target = contentStems(candidate)
  if (target.size === 0) return 0
  const allowed = new Set<string>()
  for (const text of allowedTexts) {
    for (const stem of contentStems(text)) allowed.add(stem)
  }
  const roots = rootsOf(allowed)
  let fresh = 0
  for (const stem of target) {
    if (!hasStem(allowed, roots, stem)) fresh += 1
  }
  return fresh / target.size
}

export function negationCount(text: string): number {
  return text.match(NEGATION_TOKEN)?.length ?? 0
}

export function preservesMeaning(original: string, candidate: string, check: MeaningCheck): boolean {
  if (coverage(original, candidate) < check.minCoverage) return false
  if (negationCount(candidate) < negationCount(original)) return false

  const target = contentStems(candidate)
  const roots = rootsOf(target)
  for (const prohibition of check.prohibitions ?? []) {
    for (const stem of contentStems(prohibition)) {
      if (!hasStem(target, roots, stem)) return false
    }
  }
  return true
}
