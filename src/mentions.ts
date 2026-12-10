import type { Mention, Refinement } from "./types.ts"

export interface MentionCarrier {
  mention?: Mention
}

const MENTION_CONTINUATION = /[\p{L}\p{N}_./@-]/u

function remapByOffsets(mention: Mention, refinement: Refinement): Mention | undefined {
  const start = refinement.offsets[mention.start]
  const end = refinement.offsets[mention.end]
  if (start === undefined || end === undefined || end < start) return undefined
  if (refinement.text.slice(start, end) !== mention.text) return undefined
  if (!isWholeMatch(refinement.text, start, end)) return undefined
  return { ...mention, start, end }
}

function isWholeMatch(text: string, start: number, end: number): boolean {
  const before = text[start - 1]
  const after = text[end]
  const startsWithWordChar = MENTION_CONTINUATION.test(text[start] ?? "")
  const boundaryBefore = !startsWithWordChar || before === undefined || !MENTION_CONTINUATION.test(before)
  const boundaryAfter = after === undefined || !MENTION_CONTINUATION.test(after)
  return boundaryBefore && boundaryAfter
}

function relocate(mention: Mention, refinement: Refinement, taken: ReadonlySet<number>): Mention | undefined {
  if (mention.text.length === 0) return undefined

  const hint = refinement.offsets[mention.start] ?? mention.start
  let best: number | undefined

  for (
    let index = refinement.text.indexOf(mention.text);
    index !== -1;
    index = refinement.text.indexOf(mention.text, index + 1)
  ) {
    if (taken.has(index) || !isWholeMatch(refinement.text, index, index + mention.text.length)) continue
    if (best === undefined || Math.abs(index - hint) < Math.abs(best - hint)) best = index
  }

  if (best === undefined) return undefined
  return { ...mention, start: best, end: best + mention.text.length }
}

export function remapMentions(
  attachments: readonly (MentionCarrier | undefined)[],
  refinement: Refinement,
): (Mention | undefined)[] | undefined {
  const mapped: (Mention | undefined)[] = []
  const taken = new Set<number>()

  for (const attachment of attachments) {
    if (!attachment?.mention) {
      mapped.push(undefined)
      continue
    }

    const result =
      remapByOffsets(attachment.mention, refinement) ?? relocate(attachment.mention, refinement, taken)
    if (result === undefined || taken.has(result.start)) return undefined
    taken.add(result.start)
    mapped.push(result)
  }

  return mapped
}
