import assert from "node:assert/strict"
import test from "node:test"
import { collectSessionContext, redactSecrets } from "../src/context.ts"

const sessionID = "ses_1"

test("collects user and assistant messages in chronological order", async () => {
  const loader = {
    context: async () => [
      { type: "system", text: "system instructions" },
      { type: "user", text: "мы делаем магазин кроссовок" },
      { type: "shell", command: "ls" },
      {
        type: "assistant",
        content: [
          { type: "reasoning", text: "thinking" },
          { type: "text", text: "Использую каталог товаров и корзину" },
        ],
      },
      { type: "synthetic", text: "synthetic note" },
      { type: "user", text: "добавь фильтр по размеру" },
    ],
  }

  const context = await collectSessionContext({ sessionID, loader })

  assert.equal(
    context,
    [
      "User: мы делаем магазин кроссовок",
      "Assistant: Использую каталог товаров и корзину",
      "User: добавь фильтр по размеру",
    ].join("\n"),
  )
})

test("keeps only the newest messages within the message limit", async () => {
  const messages = Array.from({ length: 10 }, (_, index) => ({
    type: "user",
    text: `сообщение ${String(index + 1)}`,
  }))

  const context = await collectSessionContext({
    sessionID,
    loader: { context: async () => messages },
    maxMessages: 3,
  })

  assert.equal(context, "User: сообщение 8\nUser: сообщение 9\nUser: сообщение 10")
})

test("drops the current prompt and duplicate neighbours", async () => {
  const loader = {
    context: async () => [
      { type: "user", text: "сделай лендинг" },
      { type: "user", text: "сделай   лендинг" },
      { type: "assistant", content: [{ type: "text", text: "готово" }] },
    ],
  }

  const context = await collectSessionContext({
    sessionID,
    loader,
    exclude: "сделай лендинг",
  })

  assert.equal(context, "Assistant: готово")
})

test("redacts secrets from session messages", async () => {
  assert.equal(redactSecrets("ключ sk-abcdefghijklmnop123456"), "ключ [redacted]")
  assert.equal(redactSecrets("token=ghp_abcdefghijklmnopqrstuvwx"), "token=[redacted]")

  const context = await collectSessionContext({
    sessionID,
    loader: {
      context: async () => [
        { type: "user", text: "мой ключ sk-abcdefghijklmnop123456 не потеряй" },
      ],
    },
  })

  assert.equal(context, "User: мой ключ [redacted] не потеряй")
})

test("caps the total size and truncates long messages", async () => {
  const loader = {
    context: async () => [
      { type: "user", text: "a".repeat(500) },
      { type: "assistant", content: [{ type: "text", text: "b".repeat(500) }] },
    ],
  }

  const context = await collectSessionContext({ sessionID, loader, maxChars: 200, maxMessageChars: 120 })

  assert.ok(context !== undefined)
  assert.ok(context.length <= 200)
  assert.ok(context.startsWith("User: a"))
})

test("works without a loader or with a failing loader", async () => {
  assert.equal(await collectSessionContext({ sessionID, loader: undefined }), undefined)
  assert.equal(await collectSessionContext({ sessionID, loader: {} }), undefined)
  assert.equal(
    await collectSessionContext({
      sessionID,
      loader: {
        context: async () => {
          throw new Error("unavailable")
        },
      },
    }),
    undefined,
  )
})

test("ignores unexpected payload shapes", async () => {
  assert.equal(
    await collectSessionContext({ sessionID, loader: { context: async () => "not a list" } }),
    undefined,
  )
  assert.equal(
    await collectSessionContext({ sessionID, loader: { context: async () => [] } }),
    undefined,
  )
  assert.equal(
    await collectSessionContext({
      sessionID,
      loader: { context: async () => [{ type: "user", text: "   " }, { type: "tool" }] },
    }),
    undefined,
  )
})
