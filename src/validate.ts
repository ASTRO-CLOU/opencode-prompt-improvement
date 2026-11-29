import { anchorsPreserved, noNewAnchors } from "./anchors.ts"
import type { RefineOptions } from "./types.ts"

export const KEEP_CONTENT_RATIO = 0.9
export const CHUNK_MIN_RATIO = 0.8
export const CHUNK_MAX_RATIO = 1.12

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
  return isAcceptable(original, candidate, options) && noNewAnchors(original, candidate)
}

export function keepsContent(original: string, candidate: string): boolean {
  return candidate.length >= original.length * KEEP_CONTENT_RATIO
}

export function isChunkAcceptable(original: string, candidate: string): boolean {
  if (candidate.trim().length === 0) return false
  if (original.length === 0) return false
  const ratio = candidate.length / original.length
  if (ratio < CHUNK_MIN_RATIO || ratio > CHUNK_MAX_RATIO) return false
  return anchorsPreserved(original, candidate) && noNewAnchors(original, candidate)
}
