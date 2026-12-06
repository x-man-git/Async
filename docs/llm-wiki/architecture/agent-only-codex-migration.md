# Agent-only workspace + Codex App Server

- Status: foundation landed in #83; chat routing / CDS / IDE removal in follow-up PR
- Related: open-claude-ui `AGENTS.md`, [Codex App Server](https://learn.chatgpt.com/docs/app-server)

## Product invariants

1. Async is an **agent-only** desktop workspace (no Monaco/IDE editing layout).
2. Visual language follows **CDS** tokens and adapted components from open-claude-ui (MIT).
3. Agent/plan turns go through **Codex App Server** (JSON-RPC over stdio), not a CLI TUI wrap.

## Auth

Codex CLI owns login. Async does not store `settings.codex.apiKey` or `authMethod`.

| Path | Notes |
| --- | --- |
| ChatGPT browser | Settings → Codex → `codex login` |
| Device code | Settings → Codex → `codex login --device-auth` |
| API key | One-shot prompt piped to `codex login --with-api-key` (not saved in Async settings) |
| Status / logout | `codex login status`, `codex logout` |
| Credential store | `~/.codex/auth.json` or the OS keyring (`config.toml` `cli_auth_credentials_store`) |

App Server reads those credentials when it starts. Turns call `ensureCodexAppServer` and `account/read`. If nobody is signed in, the turn errors with: Run Codex login from Settings (uses Codex CLI).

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
