# teamOrchestrator (removed)

**Status: removed.** The Team orchestrator (`main-src/agent/teamOrchestrator.ts` and related `team*` / `builtinTeamCatalog` modules) has been deleted.

Agent and plan turns use **Codex App Server** instead. Bots use the same Codex path for agent/plan.

Thread records may still carry optional legacy `teamSession` snapshots on disk for old threads; there is no Team UI or IPC catalog.
