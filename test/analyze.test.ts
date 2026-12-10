import assert from "node:assert/strict"
import test from "node:test"
import { analyzePrompt, stripListMarkers } from "../src/analyze.ts"
import { detectLanguage } from "../src/language.ts"

function kinds(text: string) {
  return analyzePrompt(text)?.clauses.map((clause) => `${clause.kind}:${clause.text}`)
}

test("detects languages by script and common words", () => {
  assert.equal(detectLanguage("сделай сайт"), "ru")
  assert.equal(detectLanguage("make a website"), "en")
  assert.equal(detectLanguage("erstelle eine Webseite und die Tests"), "de")
  assert.equal(detectLanguage("ウェブサイトを作って"), "ja")
  assert.equal(detectLanguage("写一个网站"), "zh")
})

test("splits a casual prompt into actions and prohibitions", () => {
  const analysis = analyzePrompt("fix the bug in src/app.ts, don't change the public API, add a test, and keep it small")

  assert.equal(analysis?.language, "en")
  assert.equal(analysis?.taskType, "debug")
  assert.equal(analysis?.role, "TypeScript developer")
  assert.deepEqual(analysis?.fileAnchors, ["src/app.ts"])
  assert.deepEqual(kinds("fix the bug in src/app.ts, don't change the public API, add a test, and keep it small"), [
    "action:Fix the bug in src/app.ts",
    "prohibition:Don't change the public API",
    "action:Add a test",
    "action:Keep it small",
  ])
})

test("removes greetings, hype and filler but keeps the request", () => {
  const analysis = analyzePrompt("привет, сделай пожалуйста крутой сайтик для магазина")

  assert.equal(analysis?.removedFiller, true)
  assert.equal(analysis?.hadHype, true)
  assert.deepEqual(analysis?.clauses, [{ kind: "action", text: "Сделай сайт для магазина" }])
})

test("keeps words that only look like hype in a real context", () => {
  const analysis = analyzePrompt("покажи топ 10 городов и объясни идеальный газ")
  const text = analysis?.clauses.map((clause) => clause.text).join(" ")

  assert.match(text ?? "", /топ 10/)
  assert.match(text ?? "", /идеальный газ/)
  assert.equal(analysis?.hadHype, false)
})

test("picks the task type from the leading verb and the topic role", () => {
  const physics = analyzePrompt("объясни почему спутник не падает на землю")
  const math = analyzePrompt("реши уравнение x^2 - 5x + 6 = 0")

  assert.equal(physics?.taskType, "explanation")
  assert.equal(physics?.role, "Преподаватель физики")
  assert.equal(math?.taskType, "math")
  assert.equal(math?.role, "Преподаватель математики")
})

test("an explicit role wins and is not invented otherwise", () => {
  assert.equal(analyzePrompt("ты опытный юрист, проверь договор")?.role, "Опытный юрист")
  assert.equal(analyzePrompt("hey you are a great designer make a landing page")?.explicitRole, true)
  assert.equal(analyzePrompt("please fix teh typo in this sentence")?.role, undefined)
})

test("returns nothing for blank text and strips list markers", () => {
  assert.equal(analyzePrompt("   "), undefined)
  assert.equal(stripListMarkers("1. one\n- two\nthree"), "one\ntwo\nthree")
})
