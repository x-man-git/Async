# Agent-only workspace + Codex App Server + CDS

## Product invariants

1. Async is an **agent-only** desktop workspace (no Monaco/IDE editing layout).
2. Visual language is **CDS** from open-claude-ui (MIT): clay brand, surfaces 0–3, composer 20px, IME guard — not a light token overlay on the old theme.
3. Agent/plan turns go through **Codex App Server**, sharing credentials with the **Codex CLI**.

## Auth (Codex CLI — not Async-owned)

Credentials live in the Codex CLI store (`~/.codex/auth.json` or OS keyring), same as `codex login`.

| Action | Implementation |
| --- | --- |
| ChatGPT browser | `codex login` |
| Device code | `codex login --device-auth` |
| API key (one-shot) | pipe to `codex login --with-api-key` — **not** saved in Async `settings.json` |
| Status / logout | `codex login status` / `codex logout` |

Async Settings → Codex only triggers those CLI flows and shows status. App Server reads the same credential store on `ensure`.

## Theme

Theme **product** UI (presets, accent/background pickers, Appearance nav) is removed. Light/dark follows **system** `prefers-color-scheme` via CDS tokens only.

## Chat

`runCodexChatTurn` maps App Server `item/*` onto `async-shell:chat`. Approvals use Allow once / Always allow / Deny. Team / ask / debug may still use the legacy loop.

## Agent reply stream (CDS modules)

Assistant turns render as `data-cds="AssistantMessage"` (not a `.ref-md-*` skin):

| Concern | Module |
| --- | --- |
| Prose + fences | `src/cds/chat/cdsMarkdownComponents.tsx` + `cds-prose` |
| Code blocks | `src/cds/chat/CodeBlock.tsx` + warm Shiki (`cdsWarmShikiTheme`) |
| Thinking | `src/cds/chat/ThinkingAccordion.tsx` (quiet-dots / Thought for Xs) |
| Actions | `src/cds/chat/MessageActions.tsx` |
| Scroll fade | `src/cds/chat/useScrollFadeMask.ts` (7-stop; top fade zeros near sticky users) |

## Known leftovers vs AGENTS.md

- Terminal window and built-in browser panel still carry older control chrome (tokens updated; not rebuilt control-by-control).
- Some settings subforms still use hardcoded neutrals.
- Top edge of the message-list scroll fade is suppressed while sticky user bubbles are active (bottom/mid fade still apply).
- Sidebar file-preview Shiki may still use GitHub themes; **in-stream** chat fences use the warm CDS theme.
- Springs remain CSS cubic-bezier equivalents (no framer-motion dependency).
