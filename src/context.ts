export interface ContextLoader {
  context?: (input: { sessionID: string }) => Promise<unknown>
}

export interface CollectContextInput {
  sessionID: string
  loader: ContextLoader | undefined
  exclude?: string
  maxMessages?: number
  maxChars?: number
  maxMessageChars?: number
}

const DEFAULT_MAX_MESSAGES = 6
const DEFAULT_MAX_CHARS = 1200
const DEFAULT_MAX_MESSAGE_CHARS = 400

const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/gu,
  /\bgh[pousr]_[A-Za-z0-9]{16,}\b/gu,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/gu,
  /\bAKIA[0-9A-Z]{12,}\b/gu,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/gu,
  /\bBearer\s+[A-Za-z0-9._-]{12,}/gu,
  /\b(?:api[_-]?key|access[_-]?token|secret|password|passwd|pwd)\s*[:=]\s*\S+/giu,
]

const SKIPPED_TYPES: ReadonlySet<string> = new Set([
  "synthetic",
  "system",
  "shell",
  "compaction",
  "agent-switched",
  "model-selected",
  "location-switched",
  "idle",
])

interface MessageLike {
  type?: unknown
  text?: unknown
  content?: unknown
}

export function redactSecrets(text: string): string {
  let result = text
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, "[redacted]")
  }
  return result
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/gu, " ").trim()
}

function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text
  return `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`
}

function readMessageText(message: MessageLike): string | undefined {
  if (typeof message.text === "string") return message.text
  if (!Array.isArray(message.content)) return undefined

  const parts: string[] = []
  for (const part of message.content) {
    if (typeof part !== "object" || part === null) continue
    const record = part as { type?: unknown; text?: unknown }
    if (record.type !== "text" || typeof record.text !== "string") continue
    parts.push(record.text)
  }
  return parts.length === 0 ? undefined : parts.join("\n")
}

function readRole(message: MessageLike): string | undefined {
  if (message.type === "user") return "User"
  if (message.type === "assistant") return "Assistant"
  return undefined
}

function normalizeMessage(
  message: unknown,
  maxMessageChars: number,
  exclude: string | undefined,
): { role: string; text: string } | undefined {
  if (typeof message !== "object" || message === null) return undefined
  const record = message as MessageLike
  if (typeof record.type === "string" && SKIPPED_TYPES.has(record.type)) return undefined

  const role = readRole(record)
  if (role === undefined) return undefined

  const raw = readMessageText(record)
  if (raw === undefined) return undefined

  const text = truncate(collapseWhitespace(redactSecrets(raw)), maxMessageChars)
  if (text.length === 0) return undefined
  if (exclude !== undefined && text === collapseWhitespace(exclude)) return undefined

  return { role, text }
}

export async function collectSessionContext(input: CollectContextInput): Promise<string | undefined> {
  const loader = input.loader
  if (loader === undefined || typeof loader.context !== "function") return undefined

  let messages: unknown
  try {
    messages = await loader.context({ sessionID: input.sessionID })
  } catch {
    return undefined
  }
  if (!Array.isArray(messages) || messages.length === 0) return undefined

  const maxMessages = input.maxMessages ?? DEFAULT_MAX_MESSAGES
  const maxChars = input.maxChars ?? DEFAULT_MAX_CHARS
  const maxMessageChars = input.maxMessageChars ?? DEFAULT_MAX_MESSAGE_CHARS

  const collected: { role: string; text: string }[] = []
  for (let index = messages.length - 1; index >= 0 && collected.length < maxMessages; index--) {
    const normalized = normalizeMessage(messages[index], maxMessageChars, input.exclude)
    if (normalized === undefined) continue
    const previous = collected.at(-1)
    if (previous !== undefined && previous.text === normalized.text) continue
    collected.push(normalized)
  }
  if (collected.length === 0) return undefined

  const lines: string[] = []
  let used = 0
  for (const message of collected) {
    const separator = lines.length === 0 ? 0 : 1
    const prefix = `${message.role}: `
    const room = maxChars - used - separator - prefix.length
    if (room < 8) break
    const text = truncate(message.text, room)
    if (text.length === 0) break
    const line = `${prefix}${text}`
    lines.push(line)
    used += separator + line.length
  }
  if (lines.length === 0) return undefined

  return lines.reverse().join("\n")
}
