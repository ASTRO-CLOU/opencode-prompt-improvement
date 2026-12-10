import { detectLanguage, type LanguageCode } from "./language.ts"
import {
  DIMINUTIVES,
  EXTENSION_ROLES,
  FLATTERY_PATTERN,
  FORMAT_PATTERN,
  GREETING_PATTERN,
  HYPE_PATTERN,
  INTENSIFIER_PATTERN,
  isEnglishVerb,
  isRussianImperative,
  LABEL_PREFIX,
  LEADING_CONNECTORS,
  NEED_PREFIX,
  NEGATION_START,
  POLITENESS_PATTERN,
  ROLE_PREFIX,
  STOP_WORDS,
  TASK_SIGNALS,
  TOPIC_ROLES,
  TRAILING_CONNECTORS,
  TYPE_ROLES,
  stemPattern,
  type TaskType,
} from "./lexicon.ts"
import { contentStems } from "./meaning.ts"

export type ClauseKind = "action" | "question" | "prohibition" | "format" | "context"

export interface Clause {
  kind: ClauseKind
  text: string
}

export interface PromptAnalysis {
  language: LanguageCode
  taskType: TaskType
  role?: string
  explicitRole: boolean
  clauses: Clause[]
  removedFiller: boolean
  hadHype: boolean
  fileAnchors: string[]
}

type SplitMode = "start" | "comma" | "conjunction"

interface RawClause {
  text: string
  roleLabel: boolean
}

interface CleanState {
  removedFiller: boolean
  hadHype: boolean
}

interface DraftClause extends Clause {
  altered: boolean
}

interface RoleReading {
  role?: string
  rest: string
}

const PLACEHOLDER_OPEN = "\uE000"
const ANCHOR_PATTERN =
  /```[\s\S]*?```|`[^`\n]+`|https?:\/\/[^\s<>"']+|@[\w./@-]+|(?:\.{1,2}\/)?(?:[\w@.-]+\/)+[\w@.-]+|\b[\w-]+\.[A-Za-z0-9]{1,10}\b|\d+(?:[.,]\d+)*/gu
const PLACEHOLDER_PATTERN = /\uE000(\d+)\uE001/gu
const HAS_PLACEHOLDER = /\uE000\d+\uE001/u
const RESERVED_CHARS = /[\uE000\uE001]/u
const LIST_MARKER = /^[ \t]*(?:[-*+•]|\d+[.)])[ \t]+/gmu
const MASKED_LIST_MARKER = /^\s*(?:[-*+•]|\uE000\d+\uE001[.)])\s+/u
const ROLE_LABEL = /^(?:кто|роль|role|who)(?![\p{L}])/iu
const SENTENCE_BREAK = /(?<=[.!?;])\s+/u
const COMMA_BREAK = /\s*,\s*/u
const CONJUNCTION =
  /\s+(?:а\s+также|и\s+затем|а\s+затем|и\s+потом|and\s+then|и|а|потом|затем|and|then|also)\s+/giu
const CONTENT_WORD = /\p{L}{2,}/gu
const RUSSIAN_INFINITIVE = /^[а-яё]{2,}(?:ать|ять|еть|ить|оть|уть|ыть)(?:ся)?$/u
const IRREGULAR_INFINITIVES = new Set(
  "найти идти прийти уйти перевести привести провести вести помочь испечь беречь нести принести отнести спасти".split(" "),
)
const NOT_INFINITIVES = new Set("печать память десять девять двадцать тридцать опять кровать благодать".split(" "))
const NEGATED_MODALS = new Set("забудь будь надо нужно стоит должен должна должно".split(" "))
const NEGATED_WORD = /^не\s+(\S+)/iu
const BARE_NEGATION = /^не(?![\p{L}\p{N}_])/iu
const BARE_BE = /^будь(?![\p{L}])/iu
const MODAL_PREFIX =
  /^(?:должен|должна|должно|можешь|сможешь|будешь)(?![\p{L}])\s*|^(?:need\s+to|should|must|can|will)\s+/iu
const SECOND_PERSON = /^[а-яё]+(?:ешь|ишь|ёшь)$/u
const NOT_ROLE_ENGLISH = /^(?:going|able|supposed|required|expected|allowed|not|about)(?![\p{L}])/iu
const WH_START =
  /^(?:как|почему|зачем|что|какой|какая|какие|какое|каков|сколько|где|когда|how|why|what|which|where|when)(?![\p{L}\p{N}_-])/iu
const QUESTION_END = /\?\s*$/u
const DANGLING_TAIL =
  /(?:^|[\s,]+)(?:чтобы|so(?:\s+that)?\s+it(?:'s|\s+is)?|so\s+that)(?:\s+(?:всё|все|это|оно))?(?:\s+(?:было|был|была|были|будет|стало))?$/iu
const LEADING_VERB_WEIGHT = 3
const LEADING_VERB_TYPES: ReadonlyArray<readonly [RegExp, TaskType]> = [
  [/^(?:объясни|поясни|расскажи|опиши|explain|describe|clarify)/u, "explanation"],
  [/^(?:переведи|translate)/u, "translation"],
  [/^(?:сравни|проанализируй|оцени|compare|analy[sz]e|evaluate)/u, "analysis"],
  [/^(?:исправь|почини|отладь|fix|debug)/u, "debug"],
  [/^(?:реши|посчитай|вычисли|докажи|solve|calculate|compute|prove)/u, "math"],
  [/^(?:спланируй|распланируй|plan)$/u, "planning"],
  [/^(?:извлеки|выпиши|вытащи|extract)/u, "extraction"],
  [/^(?:отревьюй|review)$/u, "review"],
]
const EQUATION = /\d\s*[=^]|\^\s*\d|[a-zа-яё]\s*=\s*-?\d/iu
const FILE_NAME = /[\p{L}_][\w-]*\.[A-Za-z][A-Za-z0-9]{1,9}$/u
const ENGLISH_WEAK_VERBS = new Set(
  "test list plan use help design draft format structure review research sort group document split merge answer start finish continue debug move draw run return outline".split(" "),
)
const ENGLISH_OBJECT_STARTERS = new Set(
  "a an the it its them this that these those my our your his her their all every each me us him how why what which where whether sure up out some any more only both one".split(" "),
)
const LEADING_NOISE = new RegExp(
  `^(?:${GREETING_PATTERN.source}|${POLITENESS_PATTERN.source}|${INTENSIFIER_PATTERN.source})[\\s,!.]*`,
  "iu",
)
const POLITENESS_BETWEEN_COMMAS = new RegExp(`,\\s*(?:${POLITENESS_PATTERN.source})\\s*,`, "giu")
const FILLER_PATTERNS = [GREETING_PATTERN, POLITENESS_PATTERN, FLATTERY_PATTERN, INTENSIFIER_PATTERN]
const HYPE_BEFORE_CONNECTOR = new RegExp(
  `(?:${HYPE_PATTERN.source})\\s*(?:,|и(?![\\p{L}])|and(?![\\p{L}]))\\s*`,
  "giu",
)
const HYPE_AFTER_CONNECTOR = new RegExp(
  `(?:\\s*,|\\s+(?:и|and))\\s+(?:${HYPE_PATTERN.source})(?=\\s*(?:[,.;!?]|$))`,
  "giu",
)
const COUNTING_SIGNALS = TASK_SIGNALS.map((signal) => ({
  type: signal.type,
  weight: signal.weight,
  pattern: new RegExp(signal.pattern.source, `${signal.pattern.flags.replace("g", "")}g`),
}))

export function stripListMarkers(text: string): string {
  return text.replace(LIST_MARKER, "")
}

function maskAnchors(text: string): { masked: string; anchors: string[] } {
  const anchors: string[] = []
  const masked = text.replace(ANCHOR_PATTERN, (match) => {
    anchors.push(match)
    return `${PLACEHOLDER_OPEN}${anchors.length - 1}\uE001`
  })
  return { masked, anchors }
}

function unmask(text: string, anchors: readonly string[]): string {
  return text.replace(PLACEHOLDER_PATTERN, (_match, index: string) => anchors[Number(index)] ?? "")
}

function capitalize(text: string): string {
  const first = text.charAt(0)
  return /\p{L}/u.test(first) ? `${first.toLocaleUpperCase()}${text.slice(1)}` : text
}

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}'’-]+$/gu, "")
}

function wordsOf(text: string): string[] {
  return text.trim().split(/\s+/u).filter((word) => word.length > 0)
}

function isRussianInfinitive(word: string): boolean {
  if (NOT_INFINITIVES.has(word)) return false
  return IRREGULAR_INFINITIVES.has(word) || RUSSIAN_INFINITIVE.test(word)
}

function startsWithAction(text: string, mode: SplitMode): boolean {
  const words = wordsOf(text)
  const first = normalizeWord(words[0] ?? "")
  if (first.length === 0) return false
  if (isRussianImperative(first)) return true
  if (isRussianInfinitive(first)) return mode !== "conjunction"
  if (!isEnglishVerb(first)) return false
  if (mode === "start" || !ENGLISH_WEAK_VERBS.has(first)) return true
  const next = words[1]
  if (next === undefined || next.startsWith(PLACEHOLDER_OPEN)) return true
  return ENGLISH_OBJECT_STARTERS.has(normalizeWord(next))
}

function isProhibitionStart(text: string): boolean {
  const trimmed = text.trim()
  const negated = NEGATED_WORD.exec(trimmed)
  if (negated) {
    const word = normalizeWord(negated[1] ?? "")
    return isRussianImperative(word) || isRussianInfinitive(word) || NEGATED_MODALS.has(word)
  }
  if (BARE_NEGATION.test(trimmed)) return false
  return NEGATION_START.test(trimmed)
}

function isRoleBoundary(words: readonly string[], index: number): boolean {
  const word = normalizeWord(words[index] ?? "")
  if (isRussianImperative(word)) return true
  if (!isEnglishVerb(word)) return false
  const next = words[index + 1]
  return next !== undefined && (next.startsWith(PLACEHOLDER_OPEN) || ENGLISH_OBJECT_STARTERS.has(normalizeWord(next)))
}

function containsImperative(text: string): boolean {
  return wordsOf(text).some((word) => isRussianImperative(normalizeWord(word)))
}

function stripLeadingNoise(text: string): string {
  let result = text.trim()
  let previous = ""
  while (result !== previous) {
    previous = result
    result = result.replace(LEADING_CONNECTORS, "").replace(LEADING_NOISE, "").trim()
  }
  return result
}

function startsClause(text: string, mode: SplitMode): boolean {
  const probe = stripLeadingNoise(text)
  if (probe.length === 0) return false
  if (startsWithAction(probe, mode) || isProhibitionStart(probe)) return true
  if (mode !== "comma") return false
  return (ROLE_PREFIX.test(probe) && !BARE_BE.test(probe)) || NEED_PREFIX.test(probe)
}

function splitByCommas(sentence: string): string[] {
  const result: string[] = []
  for (const part of sentence.split(COMMA_BREAK)) {
    const last = result.length - 1
    if (last < 0 || startsClause(part, "comma")) result.push(part)
    else result[last] = `${result[last]}, ${part}`
  }
  return result
}

function splitOnConjunctions(text: string): string[] {
  const pieces: string[] = []
  let start = 0
  for (const match of text.matchAll(CONJUNCTION)) {
    const end = match.index + match[0].length
    if (match.index < start) continue
    if (!startsClause(text.slice(end), "conjunction")) continue
    pieces.push(text.slice(start, match.index))
    start = end
  }
  pieces.push(text.slice(start))
  return pieces.filter((piece) => piece.trim().length > 0)
}

function splitClauses(masked: string): RawClause[] {
  const result: RawClause[] = []
  for (const line of masked.split(/\n+/u)) {
    let content = line.replace(MASKED_LIST_MARKER, "").trim()
    if (content.length === 0) continue
    let roleLabel = false
    const label = LABEL_PREFIX.exec(content)
    if (label) {
      roleLabel = ROLE_LABEL.test(label[0])
      content = content.slice(label[0].length).trim()
    }
    const pieces = content.split(SENTENCE_BREAK).flatMap(splitByCommas).flatMap(splitOnConjunctions)
    pieces.forEach((piece, index) => result.push({ text: piece, roleLabel: roleLabel && index === 0 }))
  }
  return result
}

function tidy(text: string): string {
  let result = text
    .replace(/[ \t]+/gu, " ")
    .replace(/\s+([,;:.!?])/gu, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/gu, "$1")
    .trim()
  let previous = ""
  while (result !== previous) {
    previous = result
    result = result.replace(LEADING_CONNECTORS, "").replace(/^[\s,;:.!—–]+/u, "").trim()
  }
  return result
    .replace(DANGLING_TAIL, "")
    .replace(TRAILING_CONNECTORS, "")
    .replace(/[\s,;:!—–-]+$/u, "")
    .trim()
}

function matchCase(source: string, replacement: string): string {
  const first = source.charAt(0)
  return first !== first.toLowerCase() ? capitalize(replacement) : replacement
}

function applyDiminutives(text: string): string {
  return DIMINUTIVES.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, (match) => matchCase(match, replacement)),
    text,
  )
}

function removeFiller(text: string): string {
  return FILLER_PATTERNS.reduce(
    (result, pattern) => result.replace(pattern, ""),
    text.replace(POLITENESS_BETWEEN_COMMAS, " "),
  )
}

function removeHype(text: string): string {
  return text.replace(HYPE_BEFORE_CONNECTOR, "").replace(HYPE_AFTER_CONNECTOR, "").replace(HYPE_PATTERN, "")
}

function cleanClause(text: string, state: CleanState): { text: string; altered: boolean } {
  const base = applyDiminutives(text)
  const withoutFiller = removeFiller(base)
  const withoutHype = removeHype(withoutFiller)
  const removedFiller = withoutFiller !== base
  const removedHype = withoutHype !== withoutFiller
  if (removedFiller) state.removedFiller = true
  if (removedHype) state.hadHype = true
  return { text: tidy(withoutHype), altered: removedFiller || removedHype }
}

function hasContent(text: string): boolean {
  if (HAS_PLACEHOLDER.test(text)) return true
  for (const match of text.toLowerCase().matchAll(CONTENT_WORD)) {
    if (!STOP_WORDS.has(match[0])) return true
  }
  return false
}

function readRole(text: string, labelled: boolean): RoleReading | undefined {
  const prefix = ROLE_PREFIX.exec(text)
  if (!prefix && !labelled) return undefined
  if (prefix && !labelled && BARE_BE.test(prefix[0])) return undefined
  const body = prefix ? text.slice(prefix[0].length).trim() : text
  if (body.length === 0) return { rest: "" }
  const modal = MODAL_PREFIX.exec(body)
  if (modal) return { rest: body.slice(modal[0].length) }
  if (startsWithAction(body, "comma") || isProhibitionStart(body)) return { rest: body }
  const words = wordsOf(body)
  if (SECOND_PERSON.test(normalizeWord(words[0] ?? "")) || NOT_ROLE_ENGLISH.test(body)) return undefined
  const splitIndex = words.findIndex((word, index) => index > 0 && isRoleBoundary(words, index))
  const roleWords = splitIndex > 0 ? words.slice(0, splitIndex) : words
  const rest = splitIndex > 0 ? words.slice(splitIndex).join(" ") : ""
  const role = tidy(roleWords.join(" "))
  return role.length > 0 ? { role, rest } : { rest }
}

function classify(text: string): Clause {
  if (isProhibitionStart(text)) return { kind: "prohibition", text }
  if (QUESTION_END.test(text) || (WH_START.test(text) && !containsImperative(text))) {
    return { kind: "question", text }
  }
  const need = NEED_PREFIX.exec(text)
  if (need && need[0].length < text.length) {
    const rest = text.slice(need[0].length).trim()
    return { kind: startsWithAction(rest, "start") ? "action" : "context", text: rest }
  }
  if (startsWithAction(text, "start")) return { kind: "action", text }
  if (FORMAT_PATTERN.test(text)) return { kind: "format", text }
  return { kind: "context", text }
}

function isRedundant(draft: DraftClause, others: readonly DraftClause[], role: string | undefined): boolean {
  if (!draft.altered || draft.kind === "action" || HAS_PLACEHOLDER.test(draft.text)) return false
  const stems = contentStems(draft.text)
  const known = new Set<string>(role === undefined ? [] : contentStems(role))
  for (const other of others) {
    for (const stem of contentStems(other.text)) known.add(stem)
  }
  return [...stems].every((stem) => known.has(stem))
}

function dedupe(drafts: readonly DraftClause[], role: string | undefined, state: CleanState): DraftClause[] {
  const unique = drafts.filter(
    (draft, index) => drafts.findIndex((other) => other.text.toLowerCase() === draft.text.toLowerCase()) === index,
  )
  const result: DraftClause[] = []
  unique.forEach((draft, index) => {
    if (isRedundant(draft, [...result, ...unique.slice(index + 1)], role)) {
      state.removedFiller = true
      return
    }
    result.push(draft)
  })
  return result
}

function collectFileAnchors(anchors: readonly string[]): string[] {
  return anchors
    .map((anchor) => anchor.replace(/^`|`$/gu, ""))
    .filter((anchor) => !anchor.startsWith("```") && !anchor.includes("://") && !anchor.startsWith("@"))
    .filter((anchor) => FILE_NAME.test(anchor))
}

function isCodeFile(anchor: string): boolean {
  return EXTENSION_ROLES.some(([pattern]) => pattern.test(anchor))
}

function leadingVerbType(clauses: readonly Clause[]): TaskType | undefined {
  const firstAction = clauses.find((clause) => clause.kind === "action" || clause.kind === "question")
  const verb = firstAction?.text.match(/^[\p{L}]+/u)?.[0]?.toLowerCase()
  if (verb === undefined) return undefined
  return LEADING_VERB_TYPES.find(([pattern]) => pattern.test(verb))?.[1]
}

function detectTaskType(text: string, fileAnchors: readonly string[], clauses: readonly Clause[]): TaskType {
  const scores = new Map<TaskType, number>()
  const add = (type: TaskType, weight: number) => scores.set(type, (scores.get(type) ?? 0) + weight)
  for (const signal of COUNTING_SIGNALS) {
    const count = text.match(signal.pattern)?.length ?? 0
    if (count > 0) add(signal.type, signal.weight * Math.min(count, 2))
  }
  const leading = leadingVerbType(clauses)
  if (leading !== undefined) add(leading, LEADING_VERB_WEIGHT)
  if (fileAnchors.some(isCodeFile)) add("code", 3)
  if (EQUATION.test(text)) add("math", 3)
  let best: TaskType = "general"
  let bestScore = 1
  for (const [type, score] of scores) {
    if (score > bestScore) {
      best = type
      bestScore = score
    }
  }
  return best
}

const CODE_ROLE_TYPES: ReadonlySet<TaskType> = new Set(["code", "debug", "review"])
const CODE_EVIDENCE = stemPattern(
  "код|функци|класс|метод|скрипт|программ|приложени|компил|репозитор|тест|api|code|function|class|method|script|program|app(?:s|lication)?(?![\\p{L}])|compil|repo|tests?(?![\\p{L}])|bug|баг",
)

function inferRole(
  masked: string,
  fileAnchors: readonly string[],
  taskType: TaskType,
  language: LanguageCode,
): string | undefined {
  const pick = (russian: string, english: string) => (language === "ru" ? russian : english)
  for (const anchor of fileAnchors) {
    const match = EXTENSION_ROLES.find(([pattern]) => pattern.test(anchor))
    if (match) return pick(match[1], match[2])
  }
  const topic = TOPIC_ROLES.find((rule) => rule.pattern.test(masked))
  if (topic) return pick(topic.ru, topic.en)
  if (CODE_ROLE_TYPES.has(taskType) && fileAnchors.length === 0 && !CODE_EVIDENCE.test(masked)) return undefined
  const typed = TYPE_ROLES[taskType]
  return typed ? pick(typed[0], typed[1]) : undefined
}

export function analyzePrompt(text: string): PromptAnalysis | undefined {
  if (text.trim().length === 0 || RESERVED_CHARS.test(text)) return undefined
  const { masked, anchors } = maskAnchors(text)
  const state: CleanState = { removedFiller: false, hadHype: false }
  const drafts: DraftClause[] = []
  let explicitRole: string | undefined

  for (const raw of splitClauses(masked)) {
    const cleaned = cleanClause(raw.text, state)
    if (!hasContent(cleaned.text)) {
      state.removedFiller = true
      continue
    }
    const reading = readRole(cleaned.text, raw.roleLabel)
    if (reading?.role !== undefined) {
      if (explicitRole === undefined) explicitRole = reading.role
      else drafts.push({ kind: "context", text: reading.role, altered: cleaned.altered })
    }
    const rest = tidy(reading ? reading.rest : cleaned.text)
    if (!hasContent(rest)) continue
    drafts.push({ ...classify(rest), altered: cleaned.altered })
  }

  const clauses = dedupe(drafts, explicitRole, state).map((draft) => ({
    kind: draft.kind,
    text: unmask(capitalize(draft.text), anchors),
  }))
  const fileAnchors = collectFileAnchors(anchors)
  const language = detectLanguage(text)
  const taskType = detectTaskType(text, fileAnchors, clauses)
  const role =
    explicitRole !== undefined
      ? unmask(capitalize(explicitRole), anchors)
      : inferRole(masked, fileAnchors, taskType, language)

  return {
    language,
    taskType,
    ...(role === undefined ? {} : { role }),
    explicitRole: explicitRole !== undefined,
    clauses,
    removedFiller: state.removedFiller,
    hadHype: state.hadHype,
    fileAnchors,
  }
}
