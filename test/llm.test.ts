import assert from "node:assert/strict"
import test from "node:test"
import {
  buildBriefPrompt,
  buildLlmPrompt,
  buildPolishPrompt,
  LLM_PROMPT_PREFIX,
  refineWithModel,
} from "../src/llm.ts"
import type { GenerateTextFn } from "../src/types.ts"

const russianPrompt = "привет ты крутой дизайнер сделай лендинг чтобы всё было топ и придумай сам"
const englishPrompt = "hey you are a great designer make a landing page and make it top"

test("russian input gets Роль, Задача and Важно headings", () => {
  const prompt = buildBriefPrompt(russianPrompt)

  assert.match(prompt, /^You rewrite a user's prompt/)
  assert.match(prompt, /Headings for this input: Роль: \/ Задача: \/ Важно:/)
  assert.match(prompt, /^Роль: /m)
  assert.match(prompt, /^Задача: /m)
  assert.match(prompt, /^Важно: /m)
  assert.doesNotMatch(prompt, /^Кто:/m)
  assert.doesNotMatch(prompt, /^Who:/m)
  assert.doesNotMatch(prompt, /Role: \/ Task: \/ Important:\n/)
})

test("other languages get Role, Task and Important headings", () => {
  const prompt = buildBriefPrompt(englishPrompt)

  assert.match(prompt, /Headings for this input: Role: \/ Task: \/ Important:/)
  assert.match(prompt, /^Role: /m)
  assert.match(prompt, /^Task: /m)
  assert.match(prompt, /^Important: /m)
  assert.doesNotMatch(prompt, /^Кто:/m)
  assert.doesNotMatch(prompt, /^Who:/m)
})

test("the brief prompt starts with the service prefix and ends with the input", () => {
  const prompt = buildBriefPrompt(englishPrompt)

  assert.ok(prompt.startsWith(LLM_PROMPT_PREFIX))
  assert.match(prompt, /Hard limit: \d+ characters total/)
  assert.match(prompt, /Improve, do not summarise/)
  assert.match(prompt, /Never invent numbers, technologies, tools, files, paths, APIs, names/)
  assert.match(prompt, /Think things through yourself: do not assume you know better/)
  assert.match(prompt, /Replace vague hype words and casual shorthand/)
  assert.match(prompt, /ask several short clarifying questions at the end/)
  assert.match(prompt, /Не делай:.*Avoid:/)
  assert.match(prompt, /\/no_think$/)
  assert.ok(prompt.includes(`<<<\n${englishPrompt}\n>>>`))
})

test("the brief prompt computes the hard limit from the input", () => {
  assert.match(buildBriefPrompt("abcd"), /Hard limit: 5 characters total/)
  assert.match(buildBriefPrompt("a".repeat(100)), /Hard limit: 140 characters total/)
})

test("session notes appear only when context is provided", () => {
  const withoutContext = buildBriefPrompt(englishPrompt)
  assert.doesNotMatch(withoutContext, /Session notes/)

  const withContext = buildBriefPrompt(englishPrompt, "User: мы делаем магазин кроссовок")
  assert.match(withContext, /Session notes \(facts you may reuse, nothing else\):/)
  assert.match(withContext, /User: мы делаем магазин кроссовок/)
  assert.match(withContext, /Use a detail only when the input or the session notes state it/)
  assert.doesNotMatch(buildBriefPrompt(englishPrompt, "   "), /Session notes/)
})

test("the polish prompt keeps structure and forbids growth", () => {
  const chunk = "нужно сделать страницу настроек и проверить её на телефоне"
  const prompt = buildPolishPrompt(chunk)

  assert.match(prompt, /^Polish the wording of one part of a longer user prompt\./)
  assert.match(prompt, /Do not summarise, merge, reorder or drop lines/)
  assert.match(prompt, /Never invent numbers/)
  assert.match(prompt, new RegExp(`Length must stay between ${String(Math.floor(chunk.length * 0.8))} and ${String(Math.ceil(chunk.length * 1.12))} characters`))
  assert.match(prompt, /\/no_think$/)
  assert.doesNotMatch(prompt, /Session notes/)
  assert.ok(prompt.includes(`<<<\n${chunk}\n>>>`))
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
