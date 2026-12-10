import assert from "node:assert/strict"
import test from "node:test"
import {
  buildBriefPrompt,
  buildLlmPrompt,
  buildPolishPrompt,
  LLM_PROMPT_PREFIX,
  refineWithModel,
} from "../src/llm.ts"
import { buildStructuredPrompt } from "../src/structure.ts"
import type { GenerateTextFn } from "../src/types.ts"

const russianPrompt = "привет ты крутой дизайнер сделай лендинг чтобы всё было топ и придумай сам"
const englishPrompt = "hey you are a great designer make a landing page and make it top"

test("russian input gets Russian headings and the Russian example", () => {
  const prompt = buildBriefPrompt(russianPrompt)

  assert.match(prompt, /^You rewrite a user's prompt/)
  assert.match(prompt, /Language: Russian/)
  assert.match(prompt, /Start with "Роль:"/)
  assert.match(prompt, /Then "Задача:"/)
  assert.match(prompt, /every prohibition under "Не делай:"/)
  assert.match(prompt, /Write every heading and line in Russian/)
  assert.match(prompt, /^Роль: Веб-дизайнер$/m)
  assert.doesNotMatch(prompt, /^Кто:/m)
  assert.doesNotMatch(prompt, /^Role: TypeScript developer$/m)
})

test("english input gets English headings and the English example", () => {
  const prompt = buildBriefPrompt(englishPrompt)

  assert.match(prompt, /Language: English/)
  assert.match(prompt, /Start with "Role:"/)
  assert.match(prompt, /Then "Task:"/)
  assert.match(prompt, /every prohibition under "Avoid:"/)
  assert.match(prompt, /^Role: TypeScript developer$/m)
  assert.doesNotMatch(prompt, /^Роль:/m)
})

test("other languages get their own headings", () => {
  const prompt = buildBriefPrompt("Bitte schreibe eine kurze Zusammenfassung des Artikels und nicht mehr als drei Sätze")

  assert.match(prompt, /Language: German/)
  assert.match(prompt, /Write every heading and line in German/)
})

test("the brief prompt puts the data first and the request last", () => {
  const prompt = buildBriefPrompt(englishPrompt)

  assert.ok(prompt.startsWith(LLM_PROMPT_PREFIX))
  assert.ok(prompt.includes(`<user_prompt>\n${englishPrompt}\n</user_prompt>`))
  const order = ["<user_prompt>", "<analysis>", "<rules>", "<example>", "Rewrite the prompt in <user_prompt> now."]
  const positions = order.map((marker) => prompt.indexOf(marker))
  assert.ok(positions.every((position) => position >= 0))
  assert.deepEqual([...positions].sort((left, right) => left - right), positions)
  assert.match(prompt, /it must ask for exactly the same thing/)
  assert.match(prompt, /add nothing the user did not ask for/)
  assert.match(prompt, /Keep every path, identifier, number, URL, code fragment, backticked text and @mention exactly as written/)
  assert.match(prompt, /Do not answer or perform the task/)
  assert.match(prompt, /\/no_think$/)
  assert.doesNotMatch(prompt, /CRITICAL|MUST/)
})

test("the analysis block carries the task type, role and rule-based draft", () => {
  const text = "fix the bug in src/app.ts, don't change the public API, add a test"
  const draft = buildStructuredPrompt(text, 0.5)
  assert.ok(draft)
  const prompt = buildBriefPrompt(text, undefined, draft)

  assert.match(prompt, /Task type: debug/)
  assert.match(prompt, /Suggested role: TypeScript developer/)
  assert.match(prompt, /For this debug task, make the symptom/)
  assert.ok(prompt.includes(`Rule-based draft (faithful to the prompt, may read awkwardly):\n${draft.text}`))
})

test("the brief prompt computes the length limit from the input and the draft", () => {
  assert.match(buildBriefPrompt("abcd"), /at most 6 characters\./)
  assert.match(buildBriefPrompt("a".repeat(100)), /at most 150 characters\./)
})

test("session notes appear only when context is provided", () => {
  const withoutContext = buildBriefPrompt(englishPrompt)
  assert.doesNotMatch(withoutContext, /<session_notes>/)

  const withContext = buildBriefPrompt(englishPrompt, "User: мы делаем магазин кроссовок")
  assert.match(withContext, /<session_notes>\nUser: мы делаем магазин кроссовок\n<\/session_notes>/)
  assert.match(withContext, /Use session notes only to resolve references already present in the prompt/)
  assert.doesNotMatch(buildBriefPrompt(englishPrompt, "   "), /<session_notes>/)
})


test("the polish prompt keeps structure and forbids growth", () => {
  const chunk = "нужно сделать страницу настроек и проверить её на телефоне"
  const prompt = buildPolishPrompt(chunk)

  assert.match(prompt, /^Polish the wording of one part of a longer user prompt\./)
  assert.match(prompt, /<task>/)
  assert.match(prompt, /<rules>/)
  assert.match(prompt, /<output_format>/)
  assert.match(prompt, /Do not summarise, merge, reorder or drop lines/)
  assert.match(prompt, /Never invent numbers/)
  assert.match(prompt, /Do not add examples, headings, notes, XML tags or explanations/)
  assert.match(prompt, new RegExp(`Length must stay between ${String(Math.floor(chunk.length * 0.8))} and ${String(Math.ceil(chunk.length * 1.12))} characters`))
  assert.match(prompt, /\/no_think$/)
  assert.doesNotMatch(prompt, /<session_notes>/)
  assert.ok(prompt.includes(`<user_prompt>\n${chunk}\n</user_prompt>`))
})

test("buildLlmPrompt stays an alias of the brief prompt", () => {
  assert.equal(buildLlmPrompt(englishPrompt), buildBriefPrompt(englishPrompt))
})

test("refineWithModel sends the selected prompt and returns trimmed text", async () => {
  let received: { prompt?: string; model?: unknown; signal?: AbortSignal } = {}
  const generate: GenerateTextFn = async (input, options) => {
    received = { prompt: input.prompt, model: input.model, signal: options?.signal }
    return { text: "  Role: You\nTask: Fix the typo\nImportant: Keep the tone  " }
  }

  const result = await refineWithModel(
    generate,
    englishPrompt,
    { providerID: "provider", id: "cheap" },
    5000,
  )

  assert.equal(result, "Role: You\nTask: Fix the typo\nImportant: Keep the tone")
  assert.ok(received.prompt?.startsWith(LLM_PROMPT_PREFIX))
  assert.deepEqual(received.model, { providerID: "provider", id: "cheap" })
  assert.ok(received.signal instanceof AbortSignal)
})

test("refineWithModel uses the polish prompt in polish mode", async () => {
  let received = ""
  const generate: GenerateTextFn = async (input) => {
    received = input.prompt
    return "готово"
  }

  await refineWithModel(
    generate,
    "нужно проверить настройки",
    { providerID: "provider", id: "cheap" },
    5000,
    { mode: "polish" },
  )

  assert.match(received, /^Polish the wording/)
})

test("refineWithModel ignores empty responses", async () => {
  const generate: GenerateTextFn = async () => ({ text: "   " })

  assert.equal(
    await refineWithModel(generate, englishPrompt, { providerID: "provider", id: "cheap" }, 5000),
    undefined,
  )
})
