import { analyzePrompt, type PromptAnalysis } from "./analyze.ts"
import { detectLanguage, headingsFor, type LanguageCode } from "./language.ts"
import { DETAIL_HEADINGS, type TaskType } from "./lexicon.ts"
import type { StructuredPrompt } from "./structure.ts"
import type { GenerateTextFn, ModelRef } from "./types.ts"
import { CHUNK_MAX_RATIO, CHUNK_MIN_RATIO } from "./validate.ts"

export const LLM_PROMPT_PREFIX =
  "You rewrite a user's prompt into a clearer, better structured brief."

export type LlmMode = "brief" | "polish"

export interface LlmRequestExtras {
  mode?: LlmMode
  context?: string
  draft?: StructuredPrompt
}

const BRIEF_LIMIT_RATIO = 1.5

const LANGUAGE_NAMES: Record<LanguageCode, string> = {
  ru: "Russian",
  en: "English",
  de: "German",
  es: "Spanish",
  fr: "French",
  it: "Italian",
  pt: "Portuguese",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  ar: "Arabic",
  hi: "Hindi",
}

const TYPE_FOCUS: Record<TaskType, string> = {
  code: "files, stack, expected behaviour and tests",
  debug: "the symptom, where it happens, expected versus actual behaviour",
  review: "what to check and how to report findings",
  math: "the given data, what to find and the solution steps",
  analysis: "what to compare, the criteria and the conclusion",
  writing: "audience, tone, length and format",
  translation: "source and target language and tone",
  explanation: "level of detail and examples",
  extraction: "the fields to extract and the output format",
  planning: "goal, steps, deadlines and constraints",
  design: "style, audience and constraints",
  research: "the question, scope and sources",
  general: "the requested result",
}

const RUSSIAN_EXAMPLE = `<example>
Input: сделай лендинг для магазина кроссовок, стиль минимализм, без анимаций, чтобы было топ
Output:
Роль: Веб-дизайнер
Задача: Сделай лендинг для магазина кроссовок
Требования к дизайну:
- Стиль — минимализм
- Высокое качество результата
Не делай: Не используй анимации
</example>`

const ENGLISH_EXAMPLE = `<example>
Input: hey, fix the bug in src/app.ts, don't change the public API, add a test and keep it small pls
Output:
Role: TypeScript developer
Task:
1. Fix the bug in src/app.ts
2. Add a test
3. Keep the fix small
Avoid: Do not change the public API
</example>`

interface BriefPlan {
  language: LanguageCode
  taskType: TaskType
  role: string | undefined
}

function planFor(text: string, analysis: PromptAnalysis | undefined): BriefPlan {
  if (analysis === undefined) {
    return { language: detectLanguage(text), taskType: "general", role: undefined }
  }
  return { language: analysis.language, taskType: analysis.taskType, role: analysis.role }
}

function detailsHeading(plan: BriefPlan): string {
  const [russian, english] = DETAIL_HEADINGS[plan.taskType]
  if (plan.language === "ru") return russian
  if (plan.language === "en") return english
  return headingsFor(plan.language).details
}

function analysisBlock(plan: BriefPlan, draft: StructuredPrompt | undefined): string {
  const lines = [
    `Language: ${LANGUAGE_NAMES[plan.language]}`,
    `Task type: ${plan.taskType}`,
    `Suggested role: ${plan.role ?? "none"}`,
  ]
  if (draft !== undefined) {
    lines.push("Rule-based draft (faithful to the prompt, may read awkwardly):", draft.text)
  }
  return `<analysis>\n${lines.join("\n")}\n</analysis>`
}

function rulesBlock(plan: BriefPlan): string {
  const headings = headingsFor(plan.language)
  const language = LANGUAGE_NAMES[plan.language]

  return `<rules>
- The brief replaces the original prompt, so it must ask for exactly the same thing. Keep every action, object, constraint, prohibition and question; add nothing the user did not ask for.
- Fix grammar and typos, replace slang and hype words with neutral precise words, and drop greetings, flattery and filler.
- Start with "${headings.role}:" and the suggested role, or another job title of two or more words that the prompt supports. Omit the role line if nothing supports a role.
- Then "${headings.task}:" with the actions as imperatives in the user's order, keeping the user's verbs. Number them "1." "2." when there are two or more.
- Put remaining details and quality requirements under "${detailsHeading(plan)}:", the requested answer format under "${headings.format}:" (only if the user asked for one), and every prohibition under "${headings.avoid}:".
- Omit empty sections and mention each requirement once. Use "- " for list items inside a section.
- For this ${plan.taskType} task, make ${TYPE_FOCUS[plan.taskType]} explicit only where the prompt states them; leave missing details out instead of guessing.
- Keep every path, identifier, number, URL, code fragment, backticked text and @mention exactly as written.
- Use session notes only to resolve references already present in the prompt.
- Write every heading and line in ${language}. Use plain text: no markdown emphasis, XML tags, quotes, blank lines or explanations. Do not answer or perform the task.
</rules>`
}

function exampleFor(language: LanguageCode): string {
  return language === "ru" ? RUSSIAN_EXAMPLE : ENGLISH_EXAMPLE
}

function notesBlock(context: string | undefined): string {
  if (context === undefined || context.trim().length === 0) return ""
  return `<session_notes>\n${context}\n</session_notes>\n\n`
}

export function buildBriefPrompt(text: string, context?: string, draft?: StructuredPrompt): string {
  const plan = planFor(text, draft?.analysis ?? analyzePrompt(text))
  const limit = Math.floor(Math.max(text.length, draft?.text.length ?? 0) * BRIEF_LIMIT_RATIO)

  return `${LLM_PROMPT_PREFIX}

<user_prompt>
${text}
</user_prompt>

${analysisBlock(plan, draft)}

${notesBlock(context)}${rulesBlock(plan)}

${exampleFor(plan.language)}

Rewrite the prompt in <user_prompt> now. Reply with the brief only, at most ${String(limit)} characters.
/no_think`
}

export function buildPolishPrompt(text: string): string {
  const min = Math.floor(text.length * CHUNK_MIN_RATIO)
  const max = Math.ceil(text.length * CHUNK_MAX_RATIO)

  return `Polish the wording of one part of a longer user prompt.

<task>
Rewrite only the wording of the text in <user_prompt>. Reply with the polished part only.
</task>

<rules>
- Keep the same language, meaning, order and structure. Do not summarise, merge, reorder or drop lines.
- Keep every line, list marker, heading, path, identifier, number, URL, code fragment, backticked text and @mention exactly as written. Add no new ones.
- Fix only wording: remove filler and repetition, fix grammar, punctuation and unclear phrasing, make instructions direct.
- Never invent numbers, technologies, tools, files, paths, APIs, names or requirements. Never answer the task.
- Do not add examples, headings, notes, XML tags or explanations.
</rules>

<output_format>
Reply with the polished part only.
Length must stay between ${String(min)} and ${String(max)} characters.
</output_format>

<user_prompt>
${text}
</user_prompt>
/no_think`
}

export function buildLlmPrompt(text: string, context?: string, draft?: StructuredPrompt): string {
  return buildBriefPrompt(text, context, draft)
}

function unwrap(value: unknown): string | undefined {
  if (typeof value === "string") return value
  if (typeof value !== "object" || value === null) return undefined
  const record = value as { text?: unknown; data?: { text?: unknown } }
  if (typeof record.text === "string") return record.text
  if (typeof record.data?.text === "string") return record.data.text
  return undefined
}

const THINK_BLOCK = /<think>[\s\S]*?<\/think>/giu
const WRAPPING_FENCE = /^```[\w-]*\n([\s\S]*?)\n```$/u

function cleanResponse(raw: string): string {
  const withoutThinking = raw.replace(THINK_BLOCK, "").trim()
  const fence = WRAPPING_FENCE.exec(withoutThinking)
  return (fence?.[1] ?? withoutThinking).trim()
}

export async function refineWithModel(
  generate: GenerateTextFn,
  text: string,
  model: ModelRef,
  timeoutMs: number,
  extras: LlmRequestExtras = {},
): Promise<string | undefined> {
  const prompt =
    extras.mode === "polish"
      ? buildPolishPrompt(text)
      : buildBriefPrompt(text, extras.context, extras.draft)
  const response = await generate({ model, prompt }, { signal: AbortSignal.timeout(timeoutMs) })
  const generated = unwrap(response)
  if (generated === undefined) return undefined

  const cleaned = cleanResponse(generated)
  return cleaned.length > 0 ? cleaned : undefined
}
