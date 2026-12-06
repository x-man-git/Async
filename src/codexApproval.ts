export type CodexApprovalVerdict = 'allow_once' | 'always_allow' | 'deny';

export type CodexServerRequest = {
	id: string | number;
	method: string;
	params?: unknown;
};

const APPROVAL_METHODS = new Set([
	'item/commandExecution/requestApproval',
	'item/fileChange/requestApproval',
	'item/permissions/requestApproval',
	'execCommandApproval',
	'applyPatchApproval',
]);

export function isCodexApprovalMethod(method: string): boolean {
	return APPROVAL_METHODS.has(method);
}

export function codexApprovalFromEvent(payload: unknown): CodexServerRequest | null {
	if (!payload || typeof payload !== 'object') return null;
	const event = payload as { kind?: unknown; message?: unknown };
	if (event.kind !== 'serverRequest' || !event.message || typeof event.message !== 'object') {
		return null;
	}
	const message = event.message as { id?: unknown; method?: unknown; params?: unknown };
	if (typeof message.method !== 'string' || !isCodexApprovalMethod(message.method)) {
		return null;
	}
	if (typeof message.id !== 'string' && typeof message.id !== 'number') {
		return null;
	}
	return { id: message.id, method: message.method, params: message.params };
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function formatCommand(command: unknown): string {
	if (typeof command === 'string') return command.trim();
	if (Array.isArray(command)) {
		return command.map((part) => (typeof part === 'string' ? part : '')).filter(Boolean).join(' ').trim();
	}
	return '';
}

export function summarizeCodexApproval(method: string, params: unknown): { titleKey: string; body: string } {
	const record = asRecord(params) ?? {};
	const command = formatCommand(record.command);
	const reason = typeof record.reason === 'string' ? record.reason.trim() : '';
	const cwd = typeof record.cwd === 'string' ? record.cwd.trim() : '';
	const grantRoot = typeof record.grantRoot === 'string' ? record.grantRoot.trim() : '';
	const fileChanges = asRecord(record.fileChanges);
	const files = fileChanges ? Object.keys(fileChanges).join('\n') : '';
	const lines = [
		command,
		files,
		grantRoot ? `grantRoot: ${grantRoot}` : '',
		cwd ? `cwd: ${cwd}` : '',
		reason,
	].filter(Boolean);
	const titleKey =
		method === 'item/fileChange/requestApproval' || method === 'applyPatchApproval'
			? 'approval.titleWrite'
			: method === 'item/permissions/requestApproval'
				? 'approval.titlePermissions'
				: 'approval.titleShell';
	return { titleKey, body: lines.join('\n') || method };
}

export type CodexApprovalWire =
	| { id: string | number; result: unknown }
	| { id: string | number; error: { code: number; message: string } };

/**
 * Map Allow once / Always allow / Deny onto the Codex app-server decision
 * shapes (`accept` / `acceptForSession` / `decline`, or the legacy review
 * decision strings). Permission prompts echo the requested profile.
 */
export function buildCodexApprovalResponse(req: CodexServerRequest, verdict: CodexApprovalVerdict): CodexApprovalWire {
	if (req.method === 'item/permissions/requestApproval') {
		if (verdict === 'deny') {
			return {
				id: req.id,
				error: { code: -32000, message: 'User denied permission request' },
			};
		}
		const permissions = asRecord(req.params)?.permissions ?? {};
		return {
			id: req.id,
			result: {
				permissions,
				scope: verdict === 'always_allow' ? 'session' : 'turn',
			},
		};
	}
	if (req.method === 'execCommandApproval' || req.method === 'applyPatchApproval') {
		if (verdict === 'deny') {
			return {
				id: req.id,
				result: { decision: { denied: { rejection: 'User denied tool execution' } } },
			};
		}
		return {
			id: req.id,
			result: { decision: verdict === 'always_allow' ? 'approved_for_session' : 'approved' },
		};
	}
	return {
		id: req.id,
		result: {
			decision: verdict === 'deny' ? 'decline' : verdict === 'always_allow' ? 'acceptForSession' : 'accept',
		},
	};
}
