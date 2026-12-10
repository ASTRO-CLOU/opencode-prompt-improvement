import assert from "node:assert/strict"
import test from "node:test"
import { buildStructuredPrompt } from "../src/structure.ts"

test("builds a numbered brief with a prohibition section", () => {
  const result = buildStructuredPrompt(
    "сравни два тарифа и скажи какой выгоднее, не выдумывай цифры, покажи таблицу",
    0.5,
  )

  assert.equal(
    result?.text,
    "Роль: Финансовый аналитик\nЗадача:\n1. Сравни два тарифа\n2. Скажи какой выгоднее\n3. Покажи таблицу\nНе делай: Не выдумывай цифры",
  )
})

test("keeps paths and mentions exactly", () => {
  const result = buildStructuredPrompt("проверь @src/index.ts и поправь тесты в test/plugin.test.ts", 0.5)

  assert.match(result?.text ?? "", /1\. Проверь @src\/index\.ts/)
  assert.match(result?.text ?? "", /2\. Поправь тесты в test\/plugin\.test\.ts/)
})

test("puts the given data before the task for math", () => {
  const result = buildStructuredPrompt("реши уравнение x^2 - 5x + 6 = 0 и объясни по шагам", 0.5)

  assert.equal(
    result?.text,
    "Роль: Преподаватель математики\nЗадача:\n1. Реши уравнение x^2 - 5x + 6 = 0\n2. Объясни по шагам",
  )
})

test("replaces hype with a neutral quality line", () => {
  const result = buildStructuredPrompt("сделай крутой лендинг для кофейни, стиль минимализм", 0.5)

  assert.ok(result)
  assert.doesNotMatch(result.text, /крут/i)
  assert.match(result.text, /Высокое качество результата/)
  assert.match(result.text, /минимализм/)
})

test("leaves clean or action-less prompts alone", () => {
  assert.equal(buildStructuredPrompt("a clean prompt", 0.5), undefined)
  assert.equal(buildStructuredPrompt("hello world again", 0.5), undefined)
  assert.equal(buildStructuredPrompt("```ts\nconst a = 1\n```\nfix it", 0.5), undefined)
})

test("does not restructure an already structured prompt", () => {
  const structured = "Роль: Аналитик\nЗадача: Сравни тарифы\nВажно: Покажи таблицу"
  assert.equal(buildStructuredPrompt(structured, 0.5), undefined)
})

test("the result is idempotent", () => {
  const first = buildStructuredPrompt("fix the bug in src/app.ts, don't change the public API, add a test", 0.5)
  assert.ok(first)
  assert.equal(buildStructuredPrompt(first.text, 0.5), undefined)
})
