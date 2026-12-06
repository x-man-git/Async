# Agent-only workspace + Codex App Server

- Status: foundation landed in #83; chat routing / CDS / IDE removal in follow-up PR
- Related: open-claude-ui `AGENTS.md`, [Codex App Server](https://learn.chatgpt.com/docs/app-server)

## Product invariants

1. Async is an **agent-only** desktop workspace (no Monaco/IDE editing layout).
2. Visual language follows **CDS** tokens and adapted components from open-claude-ui (MIT).
3. Agent/plan turns go through **Codex App Server** (JSON-RPC over stdio), not a CLI TUI wrap.

## Auth

| Path | Notes |
| --- | --- |
| BYOK / API key | Default for turns (`settings.codex.apiKey` → `openAI.apiKey` → `OPENAI_API_KEY`) |
| ChatGPT browser | Settings → Codex → login; opens `authUrl` |
| Device code | Settings → Codex; shows user code + verification URL |

`settings.codex.enabled` defaults to **true**. Set `fallbackToLegacy: true` to use the built-in agent loop when the Codex CLI is missing. Team / ask / debug stay on the legacy path.

## Chat event bridge

`runCodexChatTurn` maps App Server notifications to existing `async-shell:chat` events (`delta`, `thinking_delta`, `tool_call`, `tool_result`, `tool_approval_request`, `done`, `error`). Approvals reuse `agent:toolApprovalRespond` (Allow once / Always allow / Deny).

## CDS surface

- Tokens: `vendor/open-claude-ui/cds-theme.css` + `src/styles/cds-bridge.css`
- Components: `src/cds/CdsButton.tsx`, `StatusIndicators.tsx`, composer clay send / 20px radius / IME guard, approval cards

## Remaining known gaps

- Codex file edits do not yet seed Async revert snapshots / line-usage stats.
- Multimodal (image) user parts are not forwarded to App Server turns.
- Dead CSS for `.monaco-*` may remain in stylesheets until a cleanup pass.
