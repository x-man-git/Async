import { describe, expect, it, beforeEach } from 'vitest';
import {
	clearSessionToolApprovals,
	isSessionToolAllowed,
	rememberApprovalToolName,
	resolveToolApproval,
} from './toolApprovalGate.js';

describe('resolveToolApproval', () => {
	beforeEach(() => {
		clearSessionToolApprovals();
	});

	it('invokes waiter and removes it', () => {
		const waiters = new Map<string, (approved: boolean, acceptForSession?: boolean) => void>();
		let got: { approved: boolean; acceptForSession?: boolean } | undefined;
		waiters.set('id-1', (approved, acceptForSession) => {
			got = { approved, acceptForSession };
		});
		resolveToolApproval(waiters, 'id-1', true, true);
		expect(got).toEqual({ approved: true, acceptForSession: true });
		expect(waiters.size).toBe(0);
	});

	it('remembers tool for session when acceptForSession and tool name were registered', () => {
		const waiters = new Map<string, (approved: boolean, acceptForSession?: boolean) => void>();
		waiters.set('id-2', () => {});
		rememberApprovalToolName('id-2', 'Bash');
		resolveToolApproval(waiters, 'id-2', true, true);
		expect(isSessionToolAllowed('Bash')).toBe(true);
	});

	it('does not remember a denial', () => {
		const waiters = new Map<string, (approved: boolean, acceptForSession?: boolean) => void>();
		waiters.set('id-3', () => {});
		rememberApprovalToolName('id-3', 'Bash');
		resolveToolApproval(waiters, 'id-3', false, true);
		expect(isSessionToolAllowed('Bash')).toBe(false);
	});
});
