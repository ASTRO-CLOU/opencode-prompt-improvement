import type { GenerateTextFn, ModelRef } from "./types.ts"
import { CHUNK_MAX_RATIO, CHUNK_MIN_RATIO } from "./validate.ts"

export const LLM_PROMPT_PREFIX =
  "You rewrite a user's prompt into a clearer, better structured brief."

export type LlmMode = "brief" | "polish"

export interface LlmRequestExtras {
  mode?: LlmMode
  context?: string
}

const BRIEF_RULES = `Rules:
- Improve, do not summarise. Keep every requirement, detail, tone and reminder from the input.
- Replace vague hype words and casual shorthand with precise professional wording that models understand better. For example, turn "крутой", "топовый", "сайтик" and "разраб" into clear terms like "качественный", "проект", "веб-приложение" and "разработчик". Keep the original intent and all requirements.
- Роль/Role: the role that should act, taken from the input. If the input names no role, write only "Ты" (Russian) or "You" (other languages).
- Make the role concrete: name the relevant expertise and responsibility implied by the input, for example an experienced web developer and interface architect. Do not invent tools, facts or numbers.
- Задача/Task: the concrete action and the deliverable, with the scope given in the input.
- Важно/Important: all remaining details, constraints and intent, written as clear instructions.
- You may add one short detail that the request clearly implies for its topic: a result to aim for, a next step or what to check. One per line at most.
- Never invent numbers, technologies, tools, files, paths, APIs, names, prices or facts. Use a detail only when the input or the session notes state it.
- Think things through yourself: do not assume you know better than the request. If anything is unclear, ask several short clarifying questions at the end instead of guessing.
- If the input states what must NOT be done, put those prohibitions in a final line after "Важно:"/"Important:" with the heading "Не делай:"/"Avoid:". Keep the three main lines above it.
- You may create short labelled subcategories inside "Задача:"/"Task:", "Важно:"/"Important:" and the "Не делай:"/"Avoid:" line. Keep each category on the same line as its heading.
- Keep every path, identifier, number, URL, code fragment, backticked text and @mention exactly as written. Add no new ones.
- Same language as the input. No blank lines, quotes, markdown or explanation. Never answer the task.`

function isRussian(text: string): boolean {
  return /[а-яё]/iu.test(text)
}

const RUSSIAN_EXAMPLE = `Example input: <<< привет ты крутой дизайнер сделай лендинг чтобы всё было топ и придумай сам, не используй стоковые фото >>>
Example output:
Роль: Ты — опытный веб-дизайнер и архитектор интерфейсов
Задача: Сделай лендинг с понятной структурой
Важно: Создай качественный продукт с продуманной структурой, придумай требования сам, думай самостоятельно и задай несколько уточняющих вопросов в конце, если что-то непонятно
Не делай: Не используй стоковые фото`

const ENGLISH_EXAMPLE = `Example input: <<< hey you are a great designer make a landing page and make it top, come up with ideas yourself, do not use stock photos >>>
Example output:
Role: You — an experienced web designer and interface architect
Task: Make a landing page with a clear structure
Important: Build a high-quality product with a clear structure, define the requirements yourself, think things through yourself and ask several clarifying questions at the end when unclear
Avoid: Do not use stock photos`

export function buildBriefPrompt(text: string, context?: string): string {
  const limit = Math.floor(text.length * 1.4)
  const russian = isRussian(text)
  const headings = russian ? "Роль: / Задача: / Важно:" : "Role: / Task: / Important:"
  const example = russian ? RUSSIAN_EXAMPLE : ENGLISH_EXAMPLE
  const notes =
    context === undefined || context.trim().length === 0
      ? ""
      : `\nSession notes (facts you may reuse, nothing else):\n<<<\n${context.trim()}\n>>>\n`

  return `${LLM_PROMPT_PREFIX} Reply with three lines and, only when the input states prohibitions, one final line with the heading "Не делай:" / "Avoid:".

Headings for this input: ${headings}

${BRIEF_RULES}
- Hard limit: ${String(limit)} characters total.

${example}
${notes}
User prompt:
<<<
${text}
>>>
/no_think`
}

export function buildPolishPrompt(text: string): string {
  const min = Math.floor(text.length * CHUNK_MIN_RATIO)
  const max = Math.ceil(text.length * CHUNK_MAX_RATIO)

  return `Polish the wording of one part of a longer user prompt. Reply with the polished part only and nothing else.

Rules:
- Keep the same language, meaning, order and structure. Do not summarise, merge, reorder or drop lines.
- Keep every line, list marker, heading, path, identifier, number, URL, code fragment, backticked text and @mention exactly as written. Add no new ones.
- Fix only wording: remove filler and repetition, fix grammar, punctuation and unclear phrasing, make instructions direct.
- Never invent numbers, technologies, tools, files, paths, APIs, names or requirements. Never answer the task.
- Do not add examples, headings, notes or explanations.
- Length must stay between ${String(min)} and ${String(max)} characters.

Part:
<<<
${text}
>>>
/no_think`
}

export function buildLlmPrompt(text: string, context?: string): string {
  return buildBriefPrompt(text, context)
}

function unwrap(value: unknown): string | undefined {
  if (typeof value === "string") return value
  if (typeof value === "object" && value !== null) {
    const record = value as { text?: unknown; data?: { text?: unknown } }
    if (typeof record.text === "string") return record.text
    if (typeof record.data?.text === "string") return record.data.text
  }
  return undefined
}

export async function refineWithModel(
  generate: GenerateTextFn,
  text: string,
  model: ModelRef,
  timeoutMs: number,
  extras: LlmRequestExtras = {},
): Promise<string | undefined> {
  const prompt =
    extras.mode === "polish" ? buildPolishPrompt(text) : buildBriefPrompt(text, extras.context)
  const response = await generate(
    { model, prompt },
    { signal: AbortSignal.timeout(timeoutMs) },
  )
  const generated = unwrap(response)
  if (generated === undefined) return undefined

  const trimmed = generated.trim()
  return trimmed.length > 0 ? trimmed : undefined
}
