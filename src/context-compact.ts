export const CONTEXT_CHAR_BUDGET = 1800

function normalizeLines(raw: string): string[] {
  return raw
    .split(/\r?\n/u)
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .filter((line) => line.length > 0)
}

function uniqueLines(lines: readonly string[]): string[] {
  return [...new Set(lines)]
}

function truncateToBudget(text: string, budget: number): string {
  if (text.length <= budget) return text
  return `${text.slice(0, Math.max(0, budget - 1)).trimEnd()}…`
}

export function compactContext(
  raw: string | undefined,
  budget = CONTEXT_CHAR_BUDGET,
): string | undefined {
  if (raw === undefined) return undefined

  const lines = uniqueLines(normalizeLines(raw))
  if (lines.length === 0) return undefined

  const reserve = 40
  const usable = Math.max(1, budget - reserve)
  const kept: string[] = []
  let length = 0

  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]
    if (line === undefined) continue
    const addition = line.length + (kept.length === 0 ? 0 : 1)
    if (length + addition > usable) break
    kept.unshift(line)
    length += addition
  }

  if (kept.length === 0) {
    const first = lines[0]
    if (first !== undefined) kept.push(truncateToBudget(first, usable))
  }

  const omitted = lines.length - kept.length
  const marker = omitted > 0 ? ` … (−${String(omitted)})` : ""
  return truncateToBudget(`${kept.join("\n")}${marker}`, Math.max(1, budget))
}
