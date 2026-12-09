# toolApprovalGate.ts

- Module: `main-src/agent/toolApprovalGate.ts`
- Status: slimmed after legacy agent removal.
- Theme: Codex App Server tool-approval waiters and process-session allowlist.

## Role

Shared waiters for IPC `agent:toolApprovalRespond` and Codex approval decisions (`Allow` / `Always allow` / `Deny`).

Exports kept:

- `ToolApprovalDecisionFn`
- `isSessionToolAllowed` / `clearSessionToolApprovals` / `rememberApprovalToolName`
- `resolveToolApproval`

Removed: `createToolApprovalBeforeExecute`, `toolPermissionModel`, `mistakeLimitGate` (legacy built-in loop).

## Callers

- `main-src/ipc/chatRuntime.ts` — `toolApprovalWaiters`
- `main-src/ipc/register.ts` — `agent:toolApprovalRespond`, abort cleanup
- `main-src/codex/runCodexChatTurn.ts` — registers waiters per approval request
