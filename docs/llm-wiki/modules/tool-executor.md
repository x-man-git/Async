# toolExecutor (removed)

**Status: removed.** `main-src/agent/toolExecutor.ts` and the built-in `agentTools` pool are gone.

Agent/plan tool execution is handled by **Codex App Server**. Browser / MCP / terminal capabilities remain in their own modules for settings and non-agent surfaces; they are no longer dispatched through a local agent tool executor.
