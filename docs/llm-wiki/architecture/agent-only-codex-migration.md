# Agent-only workspace + Codex App Server (slice 1)

- Status: in progress (first PR foundation)
- Related: `AGENTS.md` in [open-claude-ui](https://github.com/Caho1/open-claude-ui), Codex [App Server docs](https://learn.chatgpt.com/docs/app-server)

## Product invariants

1. Async is an **agent-only** desktop workspace. Monaco/IDE editor layout mode is removed from the shell entry points.
2. Visual language follows **Claude Design System (CDS)** tokens from open-claude-ui (MIT clean-room): clay/terracotta brand, surface/text/border tokens, four spring presets.
3. Agent turns for the new path go through **Codex App Server** (JSON-RPC over stdio), not a CLI TUI wrap.

## What this slice delivers

| Area | Change |
| --- | --- |
| Shell | Force `layoutMode === 'agent'`; remove menubar Editor/Agent layout switch; collapse `surface=editor` / `app:newEditorWindow` to agent |
| CDS | Vendor `vendor/open-claude-ui/cds-theme.css` + `src/styles/cds-bridge.css` + `cdsMotionPresets.ts` |
| Codex | Main-process `CodexAppServerClient` / `appServerHost` + IPC `codex:*` (ensure, API-key login, thread/start, turn/start) |

## Auth tradeoffs (Codex)

App Server supports:

- **API key / BYOK** via `account/login/start { type: "apiKey", apiKey }` — default path for this slice; reuses Async `settings.openAI.apiKey` / `OPENAI_API_KEY`.
- **ChatGPT sign-in** (browser managed or device code) — available on the protocol; not locked as the only product path.
- **External ChatGPT tokens** — experimental; Async already has Codex OAuth helpers (`main-src/llm/codexLogin.ts`) that could feed this later.

Commercial/hosted products should review OpenAI’s Sign-in-with-ChatGPT partner guidance; local OSS BYOK remains the practical default here.

## Explicitly out of scope (next PRs)

1. Delete unreferenced `EditorMainPanel` / Monaco IDE surface files and settings nav.
2. Replace the legacy `agentLoop.ts` chat send path with Codex turns end-to-end in the UI.
3. Full CDS component adoption (composer, message bubbles, tool approval cards).
4. ChatGPT device-code / SIWC UX in Settings.
5. Approval modal wiring for `item/*/requestApproval` server requests.
6. Packaging / bundling platform Codex binaries for release builds.

## Next PR should

- Route `chat:send` (or a parallel composer path) through `codex:threadStart` + `codex:turnStart` and map streamed `item/*` notifications into the existing chat timeline.
- Add Settings UI for Codex status + BYOK + optional ChatGPT login.
- Begin deleting dead editor modules once no imports remain.
