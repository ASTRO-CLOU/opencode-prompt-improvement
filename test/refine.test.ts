import assert from "node:assert/strict"
import test from "node:test"
import { anchorsPreserved } from "../src/anchors.ts"
import { normalizeText } from "../src/normalize.ts"
import { resolveOptions } from "../src/options.ts"
import { refinePrompt } from "../src/refine.ts"
import type { GenerateTextFn } from "../src/types.ts"

const defaults = resolveOptions(undefined)
const llmOptions = resolveOptions({ mode: "llm", model: { providerID: "provider", id: "cheap" } })

test("returns nothing when the prompt is already clean", async () => {
  assert.equal(await refinePrompt("a clean prompt", defaults), undefined)
})

test("skips commands, star prefixes and structured prompts", async () => {
  assert.equal(await refinePrompt("/review   this", defaults), undefined)
  assert.equal(await refinePrompt("*continue   here", defaults), undefined)
  assert.equal(await refinePrompt("a  b  c\n- one\n- two\n- three", defaults), undefined)
})

test("cleans a messy prompt deterministically", async () => {
  const result = await refinePrompt("hello\u200B world   again", defaults)
  assert.equal(result?.text, "hello world again")
})

test("llm mode uses the configured model and keeps anchors", async () => {
  let received: unknown
  const generate: GenerateTextFn = async (input) => {
    received = input
    return { text: "I want to fix src/a.ts, please." }
  }

  const result = await refinePrompt("i want to fix src/a.ts please", llmOptions, generate)
  assert.equal(result?.text, "I want to fix src/a.ts, please.")
  assert.deepEqual((received as { model: unknown }).model, { providerID: "provider", id: "cheap" })
})

async function assertRejectedRewrite(badOutput: string): Promise<void> {
  const original = "i want to fix src/a.ts please"
  const generate: GenerateTextFn = async () => ({ text: badOutput })
  const result = await refinePrompt(original, llmOptions, generate)
  assert.notEqual(result?.text, badOutput)
  assert.ok(result === undefined || anchorsPreserved(original, result.text))
  assert.doesNotMatch(result?.text ?? "", /src\/b\.ts|<rules>/)
}

test("rejects llm output that replaces an anchor", async () => {
  await assertRejectedRewrite("i want to fix src/b.ts please")
})

test("rejects llm output that invents a new file", async () => {
  await assertRejectedRewrite("i want to fix src/a.ts, add src/b.ts")
})

test("rejects llm output that adds service tags", async () => {
  await assertRejectedRewrite("Role: You\nTask: Fix src/a.ts\nImportant: Keep <rules>the tone</rules>")
})

test("rejects llm output that drops a prohibition", async () => {
  await assertRejectedRewrite("Fix src/a.ts and change the public API")
})

test("skips llm when the prompt has mentions", async () => {
  let called = false
  const generate: GenerateTextFn = async () => {
    called = true
    return { text: "something else" }
  }

  const result = await refinePrompt("hello\u200B world   @a.ts", llmOptions, generate, false)
  assert.equal(called, false)
  assert.equal(result?.text, "hello world @a.ts")
})

test("falls back to deterministic cleanup when generation fails", async () => {
  const generate: GenerateTextFn = async () => {
    throw new Error("provider unavailable")
  }

  const result = await refinePrompt("hello\u200B world   again", llmOptions, generate)
  assert.equal(result?.text, "hello world again")
})

const longOptions = resolveOptions({
  mode: "llm",
  model: { providerID: "provider", id: "cheap" },
  skipDetailed: false,
})

function buildLongPrompt(paragraphs = 40): string {
  const lines: string[] = []
  for (let index = 0; index < paragraphs; index++) {
    lines.push(
      `пункт ${String(index + 1)}: нужно проверить настройки темы и языка и не потерять текущие значения`,
    )
  }
  return lines.join("\n\n")
}

function extractChunk(prompt: string): string {
  const match = /<user_prompt>\n([\s\S]*?)\n<\/user_prompt>/u.exec(prompt)
  if (match?.[1] === undefined) throw new Error("chunk not found")
  return match[1]
}

function polishGenerate(transform: (chunk: string) => string): {
  generate: GenerateTextFn
  prompts: string[]
} {
  const prompts: string[] = []
  const generate: GenerateTextFn = async (input) => {
    prompts.push(input.prompt)
    return { text: transform(extractChunk(input.prompt)) }
  }
  return { generate, prompts }
}

test("polishes a long prompt in chunks while keeping order and anchors", async () => {
  const original = buildLongPrompt()
  assert.ok(original.length > 3000)
  assert.equal(await refinePrompt(original, llmOptions), undefined)

  const { generate, prompts } = polishGenerate((chunk) =>
    chunk.replaceAll("нужно проверить", "проверь"),
  )
  const result = await refinePrompt(original, longOptions, generate)

  assert.ok(result !== undefined)
  assert.notEqual(result.text, original)
  assert.match(result.text, /проверь настройки темы/)
  assert.doesNotMatch(result.text, /нужно проверить/)
  assert.ok(anchorsPreserved(original, result.text))
  assert.equal(result.text.indexOf("пункт 1:"), 0)
  assert.ok(result.text.indexOf("пункт 2:") < result.text.indexOf("пункт 3:"))
  assert.ok(prompts.length >= 2)
  assert.ok(prompts.length <= 8)
  assert.ok(prompts.every((prompt) => prompt.startsWith("Polish the wording")))
})

test("a long prompt rewrite that invents numbers is rejected", async () => {
  const original = buildLongPrompt()
  const { generate } = polishGenerate((chunk) => `${chunk} 999`)

  assert.equal(await refinePrompt(original, longOptions, generate), undefined)
})

test("a long prompt rewrite that adds service tags is rejected", async () => {
  const original = buildLongPrompt()
  const { generate } = polishGenerate((chunk) => `<rules>${chunk}</rules>`)

  assert.equal(await refinePrompt(original, longOptions, generate), undefined)
})

test("a long prompt falls back to deterministic cleanup when the model fails", async () => {
  const messy = buildLongPrompt().replaceAll(": ", ":  ")
  let reported = 0
  const generate: GenerateTextFn = async () => {
    throw new Error("provider unavailable")
  }

  const result = await refinePrompt(
    messy,
    longOptions,
    generate,
    true,
    () => {
      reported += 1
    },
  )

  assert.equal(result?.text, normalizeText(messy).text)
  assert.equal(reported, 1)
})

test("fenced code stays out of the model and unchanged in the result", async () => {
  const code = "```js\nconst value = 1   \n```"
  const original = `${buildLongPrompt(20)}\n\n${code}\n\n${buildLongPrompt(20)}`
  const { generate, prompts } = polishGenerate((chunk) =>
    chunk.replaceAll("нужно проверить", "проверь"),
  )

  const result = await refinePrompt(original, longOptions, generate)

  assert.ok(result !== undefined)
  assert.ok(result.text.includes(code))
  assert.ok(prompts.every((prompt) => !prompt.includes("const value")))
})

test("the number of long-prompt model calls stays bounded", async () => {
  const original = buildLongPrompt(80)
  assert.ok(original.length > 6000)
  const { generate, prompts } = polishGenerate((chunk) =>
    chunk.replaceAll("нужно проверить", "проверь"),
  )

  await refinePrompt(original, longOptions, generate)

  assert.ok(prompts.length <= 8)
})

test("brief mode sends the session notes to the model", async () => {
  let received = ""
  let contextCalls = 0
  const generate: GenerateTextFn = async (input) => {
    received = input.prompt
    return { text: "Role: You\nTask: Fix the typo\nImportant: Keep the tone" }
  }

  await refinePrompt(
    "please fix teh typo in this sentence",
    llmOptions,
    generate,
    true,
    undefined,
    false,
    {
      loadContext: async () => {
        contextCalls += 1
        return "User: мы делаем магазин кроссовок"
      },
    },
  )

  assert.equal(contextCalls, 1)
  assert.match(received, /<session_notes>\n/)
  assert.match(received, /User: мы делаем магазин кроссовок/)
})

test("the context loader is not called without a model call", async () => {
  let contextCalls = 0
  const loadContext = async () => {
    contextCalls += 1
    return "User: anything"
  }

  await refinePrompt("a clean prompt", defaults, undefined, true, undefined, false, { loadContext })
  assert.equal(contextCalls, 0)
})

test("a long prompt is skipped by default", async () => {
  const { generate, prompts } = polishGenerate((chunk) => chunk)
  await refinePrompt(buildLongPrompt(), llmOptions, generate)
  assert.equal(prompts.length, 0)
})
