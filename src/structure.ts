import { analyzePrompt, stripListMarkers, type Clause, type PromptAnalysis } from "./analyze.ts"
import { anchorsPreserved, noNewAnchors } from "./anchors.ts"
import { headingsFor, type SectionHeadings } from "./language.ts"
import { DETAIL_HEADINGS, QUALITY_LINE } from "./lexicon.ts"
import { preservesMeaning } from "./meaning.ts"

export interface StructuredPrompt {
  text: string
  analysis: PromptAnalysis
}

interface Section {
  heading: string
  items: string[]
  numbered: boolean
}

const CODE_FENCE = "```"
const MIN_STRUCTURED_HEADINGS = 2

function textsOf(clauses: readonly Clause[], ...kinds: Clause["kind"][]): string[] {
  return clauses.filter((clause) => kinds.includes(clause.kind)).map((clause) => clause.text)
}

function isAlreadyStructured(text: string, headings: SectionHeadings): boolean {
  const known = new Set(Object.values(headings).map((heading) => heading.toLowerCase()))
  let count = 0

  for (const line of text.split("\n")) {
    const match = /^\s*([^:\n]{1,40}):/u.exec(line)
    if (match?.[1] !== undefined && known.has(match[1].trim().toLowerCase())) count += 1
  }

  return count >= MIN_STRUCTURED_HEADINGS
}

function renderSection(section: Section): string[] {
  if (section.items.length === 0) return []
  if (section.items.length === 1) return [`${section.heading}: ${section.items[0]}`]

  return [
    `${section.heading}:`,
    ...section.items.map((item, index) => (section.numbered ? `${index + 1}. ${item}` : `- ${item}`)),
  ]
}

function buildSections(analysis: PromptAnalysis): Section[] {
  const russian = analysis.language === "ru"
  const headings = headingsFor(analysis.language)
  const pick = (pair: readonly [string, string]): string => (russian ? pair[0] : pair[1])

  const tasks = textsOf(analysis.clauses, "action", "question")
  const contexts = textsOf(analysis.clauses, "context")
  const taskItems = tasks
  const detailItems = [...contexts]
  if (analysis.hadHype) detailItems.push(pick(QUALITY_LINE))

  const task: Section = { heading: headings.task, items: taskItems, numbered: true }
  const details: Section = {
    heading: pick(DETAIL_HEADINGS[analysis.taskType]),
    items: detailItems,
    numbered: false,
  }
  const format: Section = {
    heading: headings.format,
    items: textsOf(analysis.clauses, "format"),
    numbered: false,
  }
  const avoid: Section = {
    heading: headings.avoid,
    items: textsOf(analysis.clauses, "prohibition"),
    numbered: false,
  }

  const body = analysis.taskType === "math" ? [details, task] : [task, details]
  return [...body, format, avoid]
}

function itemsLength(sections: readonly Section[]): number {
  return sections.reduce(
    (total, section) => total + section.items.reduce((sum, item) => sum + item.length, 0),
    0,
  )
}

function isFaithful(original: string, candidate: string, analysis: PromptAnalysis): boolean {
  const plainCandidate = stripListMarkers(candidate)
  if (!anchorsPreserved(original, plainCandidate)) return false
  if (!noNewAnchors(stripListMarkers(original), plainCandidate)) return false

  return preservesMeaning(original, candidate, {
    minCoverage: 1,
    prohibitions: textsOf(analysis.clauses, "prohibition"),
  })
}

export function buildStructuredPrompt(text: string, maxGrowth: number): StructuredPrompt | undefined {
  if (text.includes(CODE_FENCE)) return undefined

  const analysis = analyzePrompt(text)
  if (analysis === undefined) return undefined
  if (analysis.language !== "ru" && analysis.language !== "en") return undefined
  const needsCleanup = analysis.removedFiller || analysis.hadHype
  if (!needsCleanup && isAlreadyStructured(text, headingsFor(analysis.language))) return undefined

  const meaningful = analysis.clauses.length >= 2 || analysis.removedFiller || analysis.hadHype
  if (!meaningful || analysis.clauses.length === 0) return undefined
  if (!analysis.clauses.some((clause) => clause.kind === "action" || clause.kind === "question")) return undefined

  const sections = buildSections(analysis)
  if (itemsLength(sections) > text.length * (1 + maxGrowth)) return undefined

  const lines: string[] = []
  if (analysis.role !== undefined) lines.push(`${headingsFor(analysis.language).role}: ${analysis.role}`)
  for (const section of sections) lines.push(...renderSection(section))

  const candidate = lines.join("\n")
  if (candidate === text.trim()) return undefined
  if (!isFaithful(text, candidate, analysis)) return undefined

  return { text: candidate, analysis }
}
