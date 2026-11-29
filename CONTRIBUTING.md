# Contributing

Thanks for helping improve this project.

## Development

```sh
git clone https://github.com/ASTRO-CLOU/opencode-prompt-improvement.git
cd opencode-prompt-improvement
npm install
npm run check
```

Use Node `>=22.18.0`. OpenCode `2.3.2` is the reference runtime and the plugin targets the OpenCode V2 plugin API (`@opencode/plugin` `2.4.2`).

The server sources are plain TypeScript loaded by OpenCode. The GUI has a build step: `vite.config.ts` bundles `src/gui.ts` into `dist/gui-experimental.cjs`. That file is committed, and CI verifies it is up to date. After changing `src/gui.ts` or `src/tui.ts`, run `npm run build:gui` and include the rebuilt `dist/gui-experimental.cjs` in your commit. `npm run check` runs tests, typecheck and the GUI build.

## Ground rules

1. Keep the original language, intent, details, anchors and `@mentions` intact.
2. Never invent numbers, dates, technologies, library names, paths, URLs or facts. Creative additions are allowed only inside the topic already present in the prompt, or from grounded session context.
3. Keep deterministic mode free of model calls and network access.
4. Any new transformation must have a test covering anchors, mentions and rejection of invented content.
5. Prefer small, focused modules over large files.
6. Use clear English names; do not add debug prints or comments unless truly necessary.
7. Run `npm run check` before opening a pull request.

## Where the code lives

- `index.ts` — plugin setup, prompt hook, commands and RPC notices.
- `src/refine.ts` — refinement pipeline, fallback and long-prompt polishing.
- `src/llm.ts` — internal LLM instructions and the `Роль:` / `Role:` prompt format.
- `src/context.ts` — grounded session context with secret redaction.
- `src/validate.ts` — growth, anchor and content-preservation rules.
- `src/normalize.ts`, `src/anchors.ts`, `src/mentions.ts` — text cleanup and offset safety.
- `src/options.ts`, `src/settings.ts`, `src/budget.ts` — configuration, runtime overrides, cache and cooldown.
- `src/tui.ts`, `src/gui.ts` — toast notifications for CLI and Desktop.

Tests live in `test/`.

## Adding a transformation

- Implement it in the matching module under `src/`.
- Add unit tests under `test/`, including a fallback case.
- Update the 12 README files when behaviour or commands change.
- Run `npm run check`.

## Commit style

Use `feat:`, `fix:`, `docs:`, `test:`, `refactor:` or `chore:` prefixes.

## Reporting bugs

Open an issue with the original prompt, the refined prompt, your mode/model settings, the OpenCode version and the relevant log line. Remove private data from examples.
