# botRuntime.ts

- Module: `main-src/bots/botRuntime.ts`
- Status: verified against current source.
- Topic: How Slack/Discord/Feishu (and other) external chats reuse Async model resolution, Codex agent/plan turns, ask-mode streaming, thread storage, and workspace context.

## One-line responsibility

`botRuntime.ts` is the **main-process** bot orchestration core: it keeps a `BotSessionState` per external `conversationKey`, and **`runBotOrchestratorTurn`** runs one worker turn for inbound user text — **agent/plan via Codex App Server** (`runCodexChatTurn`), **ask via `streamChatUnified`**. There is no Leader LLM tool loop and no team mode.

## Relationship to other modules

- **Codex (agent/plan)**: `runCodexChatTurn` with `threadId` from `ensureThreadForSession`, `prepareUserTurnForChat` for skills/@files, and headless **auto-approve** `approvalWaiters` (bots have no approval UI). Codex model comes from `settings.codex.model`; `session.modelId` is still used for usage/memories. If Codex is disabled or unavailable, the turn fails with a clear English error — **no legacy agent fallback**.
- **Ask mode**: `resolveModelRequest` + `compressForSend` + `streamChatUnified`; requires a configured OpenAI-compatible / Anthropic model via `session.modelId`.
- **Threads**: `createThread`, `appendMessage`, `getThread`, etc., keyed by `session.workspaceRoot` and mode in `threadIdsByWorkspace`.
- **Context**: `prepareUserTurnForChat`, memory (`loadMemoryPrompt`), git block, dialectic / relationship prompts; ask-mode also appends `buildBotOrchestratorPrompt` (bot skills + global rules).
- **Index / LSP**: `ensureWorkspaceFileIndex`; `createBotWorkspaceLspManager` still supplies a `WorkspaceLspManager` for the bot controller (Codex path does not drive the legacy tool executor).
- **Settings merge**: `mergeAgentWithProjectSlice`, `readWorkspaceAgentProjectSlice`, `mergeAgentWithPluginRuntime` for skill prep.

## `BotSessionState` notes

- `integrationId`, `conversationKey`, `workspaceRoot`, `modelId`, `mode` (`BotComposerMode`: `agent` | `ask` | `plan` only).
- `threadIdsByWorkspace`: caches internal worker thread ids per workspace + mode.
- `leaderMessages`: short user/assistant transcript for session continuity (not a Leader tool loop).
- `browserHostWebContentsId` / `pendingQrLogin`: retained for QR-login resume helpers used by `botController`.

## Removed Leader tooling

Custom Leader tools (`run_async_task`, Feishu LLM tool bundle, native `AGENT_TOOLS` filter, headless `beforeExecuteTool`) are gone. Feishu messaging adapters (`feishuAdapter`, `feishuApiClient`, oauth, cardKit) remain; Feishu Open API tool modules that only served the Leader loop were deleted.

## Helper exports

- `getAvailableBotModels`: OpenAI-compatible / Anthropic entries from `ShellSettings`.
- `createInitialBotSession`: default model + workspace intersection with the integration config.
- `looksLikeQrLoginConfirmation` / `looksLikeQrLoginScreenshotResendRequest` / `buildQrLoginResumeUserTurn`: QR login pause/resume helpers for inbound handling.
- `createBotWorkspaceLspManager`: LSP lifecycle for the bot pipeline.
- `buildBotOrchestratorPrompt`: slim ask-mode / documentation system append (skills + global rules); no Leader tool instructions.

## When changing this file, also check

- `main-src/bots/platforms/*` and platform inbound adapters
- `main-src/bots/botController.ts`
- `main-src/codex/runCodexChatTurn.ts`
- [threadStore.ts](./thread-store.md), [workspaceContextExpand.ts](./workspace-context-expand.md)

## Primary sources

- `main-src/bots/botRuntime.ts`
- `main-src/bots/platforms/common.ts` (types and stream channels)
- `main-src/botSettingsTypes.ts`

## Related pages

- [Agent system](../architecture/agent-system.md)
- [Runtime architecture](../architecture/runtime-architecture.md)
- [State and memory](../architecture/state-and-memory.md)

## Update triggers

- New bot platform or inbound attachment semantics.
- Codex bot wiring, approval auto-accept, or ask-mode system append changes.
- QR login resume flow or thread mapping strategy changes.
