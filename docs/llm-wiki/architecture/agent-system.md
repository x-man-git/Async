# Agent system

- Status: updated after removal of the legacy built-in agent loop and Team orchestrator.
- Theme: Composer modes, model resolve, Codex App Server for agent/plan, plain streaming for ask/debug, bots.

## Modes

- `Agent` — multi-turn tool use via **Codex App Server** (required; no legacy built-in loop).
- `Plan` — planning/review via **Codex App Server**.
- `Ask` — Q&A via plain streaming chat.
- `Debug` — analysis via plain streaming chat.

Bots use the same Codex path for agent/plan turns.

## Model resolve

Ask/debug still resolve models through `main-src/llm/modelResolve.ts` (entries → providers → API params).

Agent/plan turns use Codex App Server credentials (`~/.codex` / keyring), not Async-owned API keys.

## Runtime entry points

| Concern | Module |
| --- | --- |
| Chat stream dispatch | `main-src/ipc/chatRuntime.ts` → `runCodexChatTurn` (agent/plan) or `streamChatUnified` (ask/debug) |
| Codex turn mapping | `main-src/codex/runCodexChatTurn.ts` |
| Tool approval waiters | `main-src/agent/toolApprovalGate.ts` |
| Diff apply / revert | `main-src/agent/applyAgentDiffs.ts`, `agentSnapshotStore.ts` |
| Conversation compress | `main-src/agent/conversationCompress.ts` |
| Bot runtime | `main-src/bots/botRuntime.ts` (Codex for agent/plan) |

## Removed

The following are **gone** from `main-src/agent/`:

- `agentLoop`, `agentTools`, `toolExecutor`, managed subagents
- Team orchestrator (`team*`, `builtinTeamCatalog`)
- Plan-question / request-user-input / mistake-limit gates tied to the legacy loop

See `agent-only-codex-migration.md` for product invariants.
