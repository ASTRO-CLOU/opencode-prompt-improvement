<p align="center">
  <img src="assets/banner.png" alt="opencode-prompt-improvement" width="100%">
</p>

<div align="center">

[![CI](https://github.com/ASTRO-CLOU/opencode-prompt-improvement/actions/workflows/ci.yml/badge.svg)](https://github.com/ASTRO-CLOU/opencode-prompt-improvement/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode V2](https://img.shields.io/badge/OpenCode-V2-7C3AED)](https://opencode.ai)
[![Version](https://img.shields.io/badge/version-0.0.3-emerald.svg)](package.json)

[English](README.md) | [Русский](README.ru.md) | [العربية](README.ar.md) | [Deutsch](README.de.md) | [Español](README.es.md) | [Français](README.fr.md) | [हिन्दी](README.hi.md) | [Italiano](README.it.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Português](README.pt.md) | [中文](README.zh.md)

</div>

An OpenCode plugin that rewrites your prompt before it reaches the model. You type a short message; the conversation receives a cleaner, structured version. Both the model and the UI show the rewritten text.

**Compatibility:** OpenCode V2, tested on 2.3.2+ with plugin API 2.3.2. Node.js 22.18+ for development. No telemetry, no account required for deterministic mode.

## Requirements

- OpenCode V2 (2.3.2 or newer).
- Node.js 22.18+ only if you build from source.
- Optional: a model for LLM refinement (local llama.cpp/Ollama or any provider available in OpenCode).

## Install

Install from GitHub:

```sh
opencode plugin add github:ASTRO-CLOU/opencode-prompt-improvement
```

```jsonc title="opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:ASTRO-CLOU/opencode-prompt-improvement"]
}
```

Run `/reload` in OpenCode after installation. To pin a release, use `github:ASTRO-CLOU/opencode-prompt-improvement#v0.0.3`.

## Commands

All commands report through notifications and never start an agent.

| Command | Description |
| --- | --- |
| `/imp-status` | Show state, mode, model and quota status |
| `/imp-on` / `/imp-off` | Enable or disable improvement |
| `/imp-models [filter]` | List models available to this plugin |
| `/imp-model [provider/id#variant]` | Select a model and variant; `status` shows the current one |
| `/imp-model off` | Keep cleanup, disable model calls |
| `/imp-force <prompt>` | Improve one prompt once, even when improvement is off |
| `/imp-config [key value]` | Show or change runtime settings |

`/imp-config` shows the current values, changes one setting, or clears all overrides with `reset`. Use `clear` as the value to remove a single override. Keys: `mode`, `model`, `maxGrowth`, `skipCommands`, `skipDetailed`, `detailedThreshold`, `llmTimeoutMs`. Example: `/imp-config mode math` turns on rule-based improvement without any model.

`/imp-force` re-sends your text through the prompt hook with an internal marker. It ignores the on/off switch and skip rules, but keeps every safety check. The marker never reaches the model or the transcript.

## Configuration

Settings are stored per session by the plugin commands. Plugin options can also be set globally:

```jsonc title="opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:ASTRO-CLOU/opencode-prompt-improvement"],
  "plugin": {
    "opencode-prompt-improvement": {
      "mode": "llm",
      "model": { "providerID": "llamacpp", "id": "qwen3-8b" },
      "maxGrowth": 0.4,
      "skipCommands": true,
      "skipDetailed": true,
      "detailedThreshold": 2000,
      "llmTimeoutMs": 20000
    }
  }
}
```

| Option | Default | Meaning |
| --- | --- | --- |
| `mode` | `deterministic` | `deterministic` (whitespace cleanup only), `math` (rule-based structuring, no model calls; alias `structured`) or `llm` (model rewrite with `math` and `deterministic` fallback) |
| `model` | none | Required for `llm`: `{ providerID, id, variant? }` |
| `maxGrowth` | `0.5` | Maximum content growth, 0–1 |
| `skipCommands` | `true` | Skip prompts that start with `/` |
| `skipDetailed` | `true` | Skip long or already structured prompts |
| `detailedThreshold` | `2000` | Character count considered long |
| `llmTimeoutMs` | `20000` | Timeout for the optional model call, in milliseconds |

## How it works

- One `prompt` hook runs at admission and updates both `text` and `metadata.displayText`, so the conversation shows exactly what the model receives.

- Deterministic cleanup removes zero-width characters, collapses repeated spaces and blank lines, and preserves code, mentions and anchors.

- `math` mode works without any model, in a few milliseconds. It splits the prompt into clauses, detects the language (12 languages), the task type (code, debug, review, math, analysis, writing, translation, explanation, extraction, planning, design, research) and the topic, then builds a brief that fits the task: a role only when the prompt supports it, numbered actions in your order, details under a task-specific heading (for example `Условие:` for math, `Requirements:` for code), answer format and an `Avoid:` line for prohibitions. Greetings, flattery and hype words are removed; paths, numbers, code and `@mentions` stay exactly as written. The result is used only if every meaningful word of your prompt is still there.

- In `llm` mode the rule-based draft and the analysis are sent to the model together with your prompt, so it only has to polish the wording. The plugin calls `ctx.experimental.generate.text` first (with native cancellation and the model variant); a temporary session is used only as a fallback, with temperature `0.2`.

- Meaning protection: a model rewrite is rejected if it loses more than 30% of your content words, drops a negation or prohibition, adds new paths, numbers or names, or brings in too many new words. Then the `math` draft is used, and after that plain cleanup. Prompts with `@mentions` are improved too: mentions are moved to their new positions.

- Identical prompts in one session reuse the cached result, so repeated submissions do not call the model again.

- Session notes: the last few user and assistant messages are compressed into one short block, secrets are removed, and the model may reuse only facts stated there. If the session API is missing or fails, improvement continues without notes.

- Long prompts: above `detailedThreshold` the model polishes ordered chunks instead of rewriting everything. Chunks may not grow, code blocks are never sent, and a chunk that changes anchors is discarded. Enable it with `skipDetailed: false`.

## Safety

- Every path, URL, number, identifier, backticked fragment and `@mention` must survive. New ones are rejected.

- Content may grow by at most 50% by default (headings are not counted in `math` mode); the limit is controlled by `maxGrowth` (0–1).

- Fenced code is never touched; inline code changes reject the edit.

- In brief mode a rewrite that changes the meaning is rejected (see meaning protection above); when polishing long prompts, each part must stay within 80–112% of its original length.

- Empty prompts, `/commands`, `*` prefixes and prompts over 2000 characters are skipped by default; set `skipDetailed: false` to polish long prompts. Mention offsets are remapped or the prompt is left unchanged.

## Quota protection


A free-limit or rate-limit error starts a 6-hour pause; only rule-based improvement runs during the pause.

Use `/imp-model off` to keep cleanup without model calls, or `/imp-off` to disable the plugin.

## Local models

A local model keeps refinement off any account allowance. llama.cpp gives exact control over context and VRAM; Ollama is the one-command option.

### llama.cpp (16K context)

Install the binaries, download `Qwen3-8B-Q4_K_M` (~5 GB) and start the OpenAI-compatible server. ModelScope is used as a fallback when Hugging Face resets the connection.

```powershell
winget install --id ggml.llamacpp --exact
```

```powershell
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\opencode\llama\models" | Out-Null
curl.exe -L -o "$env:LOCALAPPDATA\opencode\llama\models\Qwen3-8B-Q4_K_M.gguf" `
  "https://www.modelscope.cn/api/v1/models/unsloth/Qwen3-8B-GGUF/repo?Revision=master&FilePath=Qwen3-8B-Q4_K_M.gguf"
```

```powershell
& "$env:LOCALAPPDATA\opencode\llama\bin\llama-server.exe" `
  -m "$env:LOCALAPPDATA\opencode\llama\models\Qwen3-8B-Q4_K_M.gguf" `
  -c 16384 -ctk q8_0 -ctv q8_0 -fa on -ngl 99 `
  --port 8080 -a qwen3-8b
```

Register the server in the global OpenCode config, keeping your existing `plugins` entry:

```jsonc title="opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "model": "llamacpp/qwen3-8b",
  "providers": {
    "llamacpp": {
      "name": "llama.cpp",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "http://127.0.0.1:8080/v1" },
      "models": {
        "qwen3-8b": {
          "name": "Qwen3 8B (llama.cpp)",
          "modelID": "qwen3-8b",
          "limit": { "context": 16384, "output": 4096 }
        }
      }
    }
  }
}
```

Run `/reload`, then select the model in this plugin:

```text
/imp-model llamacpp/qwen3-8b
```

### Ollama

Install [Ollama](https://ollama.com), start it and pull a model. OpenCode discovers it at `http://127.0.0.1:11434` automatically.

```sh
ollama serve
ollama pull qwen3:8b
```

```text
/imp-model ollama/qwen3:8b
```

| Option | Best for | Trade-off |
| --- | --- | --- |
| llama.cpp | explicit 16K context and VRAM tuning | one server command plus a config entry |
| Ollama | fastest setup and auto-discovery | fewer low-level knobs |

On an 8 GB card, 8K–16K context is enough for this plugin. A 128K context needs much more VRAM.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Plugin missing from `opencode plugin list` | Re-run install and check GitHub access; use an authenticated URL for a private fork. |
| Commands work, no toasts | Put the plugin in the global config and run `/reload`. |
| LLM mode changes nothing | Check `/imp-model status`; pick another model via `/imp-models` and `/imp-model provider/id#variant`. If the model keeps changing the meaning, its rewrite is rejected and the `math` draft is used instead. |
| Local model missing from `/imp-models` | Keep `llama-server.exe` on port 8080 or `ollama serve` running, then run `/reload`. |
| The transcript shows the original text | Run `/reload` so the server part picks up the current code. |

Logs: `~/.local/share/opencode/log/opencode.log`. For one reproduction use `OPENCODE_LOG_LEVEL=DEBUG`.

## Development

```sh
git clone https://github.com/ASTRO-CLOU/opencode-prompt-improvement.git
cd opencode-prompt-improvement
npm install
npm run check
```

`npm run check` runs tests, typecheck and the GUI build. Tests use Node 22.18+ and run TypeScript directly through `node --test`.

## License

MIT. See [LICENSE](LICENSE).
