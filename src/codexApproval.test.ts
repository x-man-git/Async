import { describe, expect, it } from 'vitest';
import {
	buildCodexApprovalResponse,
	codexApprovalFromEvent,
	summarizeCodexApproval,
} from './codexApproval';

describe('codex approval mapping', () => {
	it('recognizes app-server approval requests', () => {
		const req = codexApprovalFromEvent({
			kind: 'serverRequest',
			message: { id: 9, method: 'item/commandExecution/requestApproval', params: { command: 'ls' } },
		});
		expect(req?.id).toBe(9);
		expect(codexApprovalFromEvent({ kind: 'notification', message: { method: 'turn/started' } })).toBeNull();
	});

	it('maps allow once, always allow, and deny for command execution', () => {
		const req = { id: 3, method: 'item/commandExecution/requestApproval', params: { command: 'git status' } };
		expect(buildCodexApprovalResponse(req, 'allow_once')).toEqual({ id: 3, result: { decision: 'accept' } });
		expect(buildCodexApprovalResponse(req, 'always_allow')).toEqual({
			id: 3,
			result: { decision: 'acceptForSession' },
		});
		expect(buildCodexApprovalResponse(req, 'deny')).toEqual({ id: 3, result: { decision: 'decline' } });
	});

	it('maps legacy exec approvals to approved_for_session', () => {
		const req = { id: 'a', method: 'execCommandApproval', params: { command: ['npm', 'test'] } };
		expect(buildCodexApprovalResponse(req, 'always_allow')).toEqual({
			id: 'a',
			result: { decision: 'approved_for_session' },
		});
		expect(summarizeCodexApproval(req.method, req.params).body).toContain('npm test');
		expect(summarizeCodexApproval(req.method, req.params).titleKey).toBe('approval.titleShell');
	});

	it('echoes permission grants with a session scope when always allowed', () => {
		const req = {
			id: 4,
			method: 'item/permissions/requestApproval',
			params: { permissions: { network: { enabled: true } } },
		};
		expect(buildCodexApprovalResponse(req, 'always_allow')).toEqual({
			id: 4,
			result: { permissions: { network: { enabled: true } }, scope: 'session' },
		});
		expect(buildCodexApprovalResponse(req, 'deny')).toMatchObject({
			id: 4,
			error: { message: 'User denied permission request' },
		});
	});
});
