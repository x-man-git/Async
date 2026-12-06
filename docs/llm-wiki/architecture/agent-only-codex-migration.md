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

## Known leftovers vs AGENTS.md

- Terminal window and built-in browser panel still carry older control chrome (tokens updated; not rebuilt control-by-control).
- Some settings subforms still use hardcoded neutrals.
- Message list does not use the full 7-stop scroll-fade mask (conflicts with sticky user bubble).
- Shiki still uses GitHub syntax themes (blue keywords).
