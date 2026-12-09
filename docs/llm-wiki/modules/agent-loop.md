# agentLoop (removed)

**Status: removed.** The legacy built-in agent loop (`main-src/agent/agentLoop.ts`, `agentTools`, `toolExecutor`, managed subagents, etc.) has been deleted.

| Mode | Runtime |
| --- | --- |
| agent / plan | Codex App Server via `main-src/codex/runCodexChatTurn.ts` |
| ask / debug | Plain streaming via `streamChatUnified` in `main-src/ipc/chatRuntime.ts` |

Shared leftovers still under `main-src/agent/`:

- `toolApprovalGate.ts` — Codex approval waiters / session allow
- `applyAgentDiffs.ts` / `agentSnapshotStore.ts` — apply & revert file diffs
- `conversationCompress.ts` — ask/debug + bot compress
- `legacyToolCallFromText.ts` — openaiAdapter cleanup
