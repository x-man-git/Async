/**
 * Tool-approval waiters shared with Codex App Server and IPC `agent:toolApprovalRespond`.
 *
 * Session-allow helpers remember tool names the user accepted for the rest of this process.
 * Legacy built-in agent `createToolApprovalBeforeExecute` has been removed.
 */

/** Waiter may accept a second `acceptForSession` flag (Codex App Server decisions). */
export type ToolApprovalDecisionFn = (approved: boolean, acceptForSession?: boolean) => void;

/** Tool names the user accepted for the rest of this process session. */
const sessionAllowedToolNames = new Set<string>();
const approvalToolNames = new Map<string, string>();

export function isSessionToolAllowed(toolName: string): boolean {
	return sessionAllowedToolNames.has(toolName);
}

export function clearSessionToolApprovals(): void {
	sessionAllowedToolNames.clear();
	approvalToolNames.clear();
}

/** Optional: associate an approval id with a tool name so `acceptForSession` can stick. */
export function rememberApprovalToolName(approvalId: string, toolName: string): void {
	approvalToolNames.set(approvalId, toolName);
}

function takeApprovalTool(approvalId: string): string | undefined {
	const name = approvalToolNames.get(approvalId);
	approvalToolNames.delete(approvalId);
	return name;
}

/** Resolve a pending approval from IPC. `acceptForSession` remembers the tool name when known. */
export function resolveToolApproval(
	waiters: Map<string, ToolApprovalDecisionFn>,
	approvalId: string,
	approved: boolean,
	acceptForSession = false
): void {
	const toolName = takeApprovalTool(approvalId);
	if (approved && acceptForSession && toolName) {
		sessionAllowedToolNames.add(toolName);
	}
	const fn = waiters.get(approvalId);
	if (fn) {
		waiters.delete(approvalId);
		fn(approved, acceptForSession);
	}
}
