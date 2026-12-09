# Agent-only workspace + Codex App Server + CDS

## Product invariants

1. Async is an **agent-only** desktop workspace (no Monaco/IDE editing layout).
2. Visual language is **CDS** from open-claude-ui (MIT): clay brand, surfaces 0–3, composer 20px, IME guard — not a light token overlay on the old theme.
3. Agent/plan turns go through **Codex App Server**, sharing credentials with the **Codex CLI**.
4. Ask/debug use plain streaming chat (not Codex tools).
5. The legacy built-in agent loop and Team orchestrator are **removed**.

## Auth (Codex CLI — not Async-owned)

Credentials live in the Codex CLI store (`~/.codex/auth.json` or OS keyring), same as `codex login`.

| Action | Implementation |
| --- | --- |
| ChatGPT browser | `codex login` |
| Device code | `codex login --device-auth` |
| API key (one-shot) | pipe to `codex login --with-api-key` — **not** saved in Async `settings.json` |
| Status / logout | `codex login status` / `codex logout` |

Async Settings → Codex only triggers those CLI flows and shows status. App Server reads the same credential store on `ensure`.

There is **no** `fallbackToLegacy` path when Codex is missing; surface an install/configure error instead.

## Theme

Theme **product** UI (presets, accent/background pickers, Appearance nav) is removed. Light/dark follows **system** `prefers-color-scheme` via CDS tokens only.

## Chat

`runCodexChatTurn` maps App Server `item/*` onto `async-shell:chat`. Approvals use Allow once / Always allow / Deny.

Ask / debug use `streamChatUnified` without the removed agent tool stack.

## Agent reply stream (CDS modules)

Assistant turns render as `data-cds="AssistantMessage"` (not a `.ref-md-*` skin):

| Concern | Module |
| --- | --- |
| Prose + fences | `src/cds/chat/cdsMarkdownComponents.tsx` + `cds-prose` |
| Code blocks | `src/cds/chat/CodeBlock.tsx` + warm Shiki (`cdsWarmShikiTheme`) |
| Thinking | `src/cds/chat/ThinkingAccordion.tsx` (live `Thinking…` + quiet-dots; settles to Thought for Xs once answer prose streams) |
| Actions | `src/cds/chat/MessageActions.tsx` + user/assistant time labels |
| Tool cards | `src/AgentToolCard.tsx` (wired for `tool_call`; ActivityGroup remains primary stream) |
| Scroll fade | `src/cds/chat/useScrollFadeMask.ts` (7-stop; top fade zeros near sticky users) |
| Multi-state fixture | `fixtures/cds-thread-column/index.html?state=…` |

## Reply-stream interaction physics (post-#86 follow-up)

Compared against open-claude-ui `useClaudeScrollPinning` / `ChatMessageBubbles` / `ThinkingAccordion`:

| Interaction | Async behavior |
| --- | --- |
| Scroll pin tolerance | 40px (`MESSAGES_PIN_TOLERANCE_PX`) |
| Streaming re-pin cooldown | 150ms; wheel/touch/keyboard `markUserInput` releases pin immediately |
| Jump control | shown past 120px from bottom |
| User bubble | 300px collapse mask + Show more/less; MessageActions Copy/Edit (not a wrapping `<button>`) |
| Thinking | live lock-open + Copy as quote; preflight done starts collapsed |
| Scroll fade sticky | top fade zeros when `.ref-msg-sticky-user-wrap` is present; sticky latch disabled while thread fits the viewport |
| Thread layout | CDS top-aligned column; **latest-turn spacer disabled** (no first-send empty canvas) |
| User bubble tint | soft tint (`rgba(255,255,255,0.1)` dark / warm personal light), not 5% alpha chip |
| Reading column | **760px** track + slots (belt-and-suspenders; do not set slots to width:100% alone) |
| UserMessage row | full-width host only — bubble chrome stays on `.ref-msg-user` (never on `[data-cds=UserMessage]`) |
| Short bubble text | `width: max-content` + `overflow-wrap: break-word` (not `anywhere`) + no `pre-wrap` on chrome |
| Hollow preflight | skipped for finished prose-only agent turns + CSS `:not(:has(.ref-md-root))` |
| User MessageActions | `position: absolute` so opacity:0 Copy/Edit cannot invent a vertical gap |
| Electron spawn | `scripts/start-electron.mjs` must not set `windowsHide` (hides BrowserWindow on Windows) |

## Known leftovers vs AGENTS.md

- Terminal window and built-in browser panel still carry older control chrome (tokens updated; not rebuilt control-by-control).
- Some settings subforms still use hardcoded neutrals.
- User send-failure bubble + Retry is not wired (failures still toast via composer); needs a persisted message `failed` state.
- Sidebar file-preview Shiki may still use GitHub themes; **in-stream** chat fences use the warm CDS theme.
- Springs remain CSS cubic-bezier equivalents (no framer-motion dependency).
