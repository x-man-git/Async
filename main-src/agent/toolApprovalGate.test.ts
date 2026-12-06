import { describe, expect, it, beforeEach } from 'vitest';
import {
	clearSessionToolApprovals,
	createToolApprovalBeforeExecute,
	resolveToolApproval,
} from './toolApprovalGate.js';
import type { ToolCall } from './agentTools.js';

const bash = (command: string): ToolCall => ({
	id: `call-${command}`,
	name: 'Bash',
	arguments: { command },
});

describe('tool approval acceptForSession', () => {
	beforeEach(() => {
		clearSessionToolApprovals();
	});

	it('skips later prompts for the same tool after Always allow', async () => {
		const waiters = new Map<string, (approved: boolean) => void>();
		const sent: Array<{ approvalId?: string }> = [];
		const gate = createToolApprovalBeforeExecute(
			(obj) => {
				sent.push(obj as { approvalId?: string });
			},
			'thread-1',
			new AbortController().signal,
			() => ({ shellPermissionMode: 'ask_every_time', confirmShellCommands: true }),
			waiters
		);

		const first = gate(bash('rm -rf /tmp/async-not-safe'));
		const approvalId = sent[0]?.approvalId;
		expect(approvalId).toBeTruthy();
		resolveToolApproval(waiters, approvalId!, true, true);
		await expect(first).resolves.toEqual({ proceed: true });

		await expect(gate(bash('echo still-needs-session'))).resolves.toEqual({ proceed: true });
		expect(sent).toHaveLength(1);
	});

	it('does not remember a denial', async () => {
		const waiters = new Map<string, (approved: boolean) => void>();
		const sent: Array<{ approvalId?: string }> = [];
		const gate = createToolApprovalBeforeExecute(
			(obj) => {
				sent.push(obj as { approvalId?: string });
			},
			'thread-2',
			new AbortController().signal,
			() => ({ shellPermissionMode: 'ask_every_time', confirmShellCommands: true }),
			waiters
		);

		const first = gate(bash('rm -rf /tmp/async-deny'));
		resolveToolApproval(waiters, sent[0]!.approvalId!, false, true);
		await expect(first).resolves.toMatchObject({ proceed: false });

		const second = gate(bash('echo ask-again'));
		expect(sent).toHaveLength(2);
		resolveToolApproval(waiters, sent[1]!.approvalId!, false);
		await expect(second).resolves.toMatchObject({ proceed: false });
	});
});
