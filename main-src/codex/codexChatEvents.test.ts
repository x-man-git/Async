import { describe, expect, it } from 'vitest';

import { getSettings, patchSettings } from '../settingsStore.js';
import { parseAgentAssistantPayload } from '../../src/agentStructuredMessage.js';
import {
	buildCodexApprovalResponse,
	codexApprovalDecision,
	createCodexChatMapState,
	mapCodexNotificationToChatEvents,
	mapCodexServerRequestToChatEvents,
	type AsyncCodexChatEvent,
	type CodexChatMapState,
} from './codexChatEvents.js';

const ASYNC_THREAD = 'async-thread-1';

function play(
	notifications: Array<{ method: string; params?: unknown }>,
	initial: CodexChatMapState = createCodexChatMapState()
): { events: AsyncCodexChatEvent[]; state: CodexChatMapState } {
	let state = initial;
	const events: AsyncCodexChatEvent[] = [];
	for (const notification of notifications) {
		const mapped = mapCodexNotificationToChatEvents(ASYNC_THREAD, notification, state);
		state = mapped.state;
		events.push(...mapped.events);
	}
	return { events, state };
}

describe('mapCodexNotificationToChatEvents', () => {
	it('maps agent message deltas and turn/completed onto delta + done', () => {
		const { events } = play([
			{
				method: 'item/agentMessage/delta',
				params: { threadId: 'thr_1', turnId: 'turn_1', itemId: 'msg_1', delta: 'Hello' },
			},
			{
				method: 'item/agentMessage/delta',
				params: { threadId: 'thr_1', turnId: 'turn_1', itemId: 'msg_1', delta: ' world' },
			},
			{
				method: 'turn/completed',
				params: { threadId: 'thr_1', turn: { id: 'turn_1', status: 'completed', items: [] } },
			},
		]);

		expect(events.map((event) => event.type)).toEqual(['delta', 'delta', 'done']);
		expect(events[0]).toEqual({ threadId: ASYNC_THREAD, type: 'delta', text: 'Hello' });
		expect(events[1]).toEqual({ threadId: ASYNC_THREAD, type: 'delta', text: ' world' });
		const done = events[2];
		expect(done?.type).toBe('done');
		if (done?.type !== 'done') {
			return;
		}
		expect(parseAgentAssistantPayload(done.text)?.parts).toEqual([{ type: 'text', text: 'Hello world' }]);
	});

	it('maps reasoning deltas to thinking_delta and keeps them out of the transcript', () => {
		const { events } = play([
			{
				method: 'item/reasoning/summaryTextDelta',
				params: { itemId: 'r1', delta: 'secret-thought', summaryIndex: 0 },
			},
			{
				method: 'item/reasoning/textDelta',
				params: { itemId: 'r1', delta: ' more', contentIndex: 0 },
			},
			{
				method: 'item/agentMessage/delta',
				params: { itemId: 'msg_1', delta: 'Answer' },
			},
			{
				method: 'turn/completed',
				params: { turn: { id: 'turn_1', status: 'completed', items: [] } },
			},
		]);

		expect(events.filter((event) => event.type === 'thinking_delta')).toEqual([
			{ threadId: ASYNC_THREAD, type: 'thinking_delta', text: 'secret-thought' },
			{ threadId: ASYNC_THREAD, type: 'thinking_delta', text: ' more' },
		]);
		const done = events.find((event) => event.type === 'done');
		expect(done && done.type === 'done' ? done.text : '').not.toContain('secret-thought');
	});

	it('maps command execution start, output, and completion to tool events', () => {
		const { events } = play([
			{
				method: 'item/started',
				params: {
					item: {
						type: 'commandExecution',
						id: 'item_cmd',
						command: ['ls', '-la'],
						cwd: '/repo',
						status: 'inProgress',
					},
				},
			},
			{
				method: 'item/commandExecution/outputDelta',
				params: { itemId: 'item_cmd', delta: 'file.txt\n' },
			},
			{
				method: 'item/completed',
				params: {
					item: {
						type: 'commandExecution',
						id: 'item_cmd',
						command: 'ls -la',
						cwd: '/repo',
						status: 'completed',
						aggregatedOutput: 'file.txt\n',
						exitCode: 0,
					},
				},
			},
		]);

		expect(events).toEqual([
			{
				threadId: ASYNC_THREAD,
				type: 'tool_call',
				name: 'commandExecution',
				args: JSON.stringify({ command: 'ls -la', cwd: '/repo' }),
				toolCallId: 'item_cmd',
			},
			{
				threadId: ASYNC_THREAD,
				type: 'tool_progress',
				name: 'commandExecution',
				phase: 'output',
				detail: 'file.txt\n',
			},
			{
				threadId: ASYNC_THREAD,
				type: 'tool_result',
				name: 'commandExecution',
				result: 'file.txt\n',
				success: true,
				toolCallId: 'item_cmd',
			},
		]);
	});

	it('maps file changes and failed commands', () => {
		const { events } = play([
			{
				method: 'item/started',
				params: {
					item: {
						type: 'fileChange',
						id: 'item_file',
						status: 'inProgress',
						changes: [{ path: 'src/a.ts', kind: 'update', diff: '@@ -1 +1 @@' }],
					},
				},
			},
			{
				method: 'item/completed',
				params: {
					item: {
						type: 'fileChange',
						id: 'item_file',
						status: 'failed',
						changes: [{ path: 'src/a.ts', kind: 'update', diff: '@@ -1 +1 @@' }],
					},
				},
			},
			{
				method: 'item/completed',
				params: {
					item: {
						type: 'commandExecution',
						id: 'item_bad',
						command: 'false',
						status: 'failed',
						exitCode: 1,
						aggregatedOutput: 'nope',
					},
				},
			},
		]);

		expect(events[0]).toMatchObject({
			type: 'tool_call',
			name: 'fileChange',
			toolCallId: 'item_file',
		});
		expect(events[1]).toMatchObject({
			type: 'tool_result',
			name: 'fileChange',
			success: false,
			toolCallId: 'item_file',
		});
		expect(events[2]).toMatchObject({
			type: 'tool_call',
			name: 'commandExecution',
			toolCallId: 'item_bad',
		});
		expect(events[3]).toMatchObject({
			type: 'tool_result',
			name: 'commandExecution',
			result: 'nope',
			success: false,
		});
	});

	it('maps MCP tool calls and partial tool arguments', () => {
		const { events } = play([
			{
				method: 'item/mcpToolCall/inputDelta',
				params: { itemId: 'call_1', name: 'search', partialJson: '{"q":', index: 0 },
			},
			{
				method: 'item/started',
				params: {
					item: {
						type: 'mcpToolCall',
						id: 'call_1',
						server: 'docs',
						tool: 'search',
						status: 'inProgress',
						arguments: { q: 'codex' },
					},
				},
			},
			{
				method: 'item/completed',
				params: {
					item: {
						type: 'mcpToolCall',
						id: 'call_1',
						server: 'docs',
						tool: 'search',
						status: 'completed',
						arguments: { q: 'codex' },
						result: { content: [{ type: 'text', text: 'found' }] },
					},
				},
			},
		]);

		expect(events[0]).toEqual({
			threadId: ASYNC_THREAD,
			type: 'tool_input_delta',
			name: 'search',
			partialJson: '{"q":',
			index: 0,
		});
		expect(events[1]).toMatchObject({
			type: 'tool_call',
			name: 'mcp__docs__search',
			args: JSON.stringify({ server: 'docs', tool: 'search', arguments: { q: 'codex' } }),
		});
		expect(events[2]).toMatchObject({
			type: 'tool_result',
			name: 'mcp__docs__search',
			result: 'found',
			success: true,
			toolCallId: 'call_1',
		});
	});

	it('uses the completed agent message when no deltas were streamed', () => {
		const { events } = play([
			{
				method: 'item/completed',
				params: { item: { type: 'agentMessage', id: 'msg_9', text: 'Only final' } },
			},
			{
				method: 'turn/completed',
				params: { turn: { id: 'turn_9', status: 'completed', items: [] } },
			},
		]);
		expect(events[0]).toEqual({ threadId: ASYNC_THREAD, type: 'delta', text: 'Only final' });
		const done = events[1];
		expect(done?.type).toBe('done');
		if (done?.type === 'done') {
			expect(parseAgentAssistantPayload(done.text)?.parts).toEqual([{ type: 'text', text: 'Only final' }]);
		}
	});

	it('does not repeat text already emitted when the completed item includes the snapshot', () => {
		const { events } = play([
			{
				method: 'item/agentMessage/delta',
				params: { itemId: 'msg_1', delta: 'Hel' },
			},
			{
				method: 'item/completed',
				params: { item: { type: 'agentMessage', id: 'msg_1', text: 'Hello' } },
			},
		]);
		expect(events.map((event) => (event.type === 'delta' ? event.text : event.type))).toEqual(['Hel', 'lo']);
	});

	it('maps plan deltas into the assistant transcript', () => {
		const { events } = play([
			{ method: 'item/plan/delta', params: { itemId: 'plan_1', delta: '# Plan' } },
			{
				method: 'turn/completed',
				params: { turn: { id: 'turn_p', status: 'completed' } },
			},
		]);
		expect(events[0]).toEqual({ threadId: ASYNC_THREAD, type: 'delta', text: '# Plan' });
	});

	it('emits error on a failed turn and done with partial text when interrupted', () => {
		const failed = play([
			{ method: 'error', params: { error: { message: 'quota exceeded' } } },
			{
				method: 'turn/completed',
				params: { turn: { id: 'turn_f', status: 'failed', error: null, items: [] } },
			},
		]);
		expect(failed.events).toEqual([
			{ threadId: ASYNC_THREAD, type: 'error', message: 'quota exceeded' },
		]);

		const interrupted = play([
			{ method: 'item/agentMessage/delta', params: { itemId: 'msg_1', delta: 'Partial' } },
			{
				method: 'turn/completed',
				params: { turn: { id: 'turn_i', status: 'interrupted', items: [] } },
			},
		]);
		const done = interrupted.events.find((event) => event.type === 'done');
		expect(done?.type).toBe('done');
		if (done?.type === 'done') {
			expect(parseAgentAssistantPayload(done.text)?.parts).toEqual([{ type: 'text', text: 'Partial' }]);
		}
	});

	it('attaches token usage from thread/tokenUsage/updated onto done', () => {
		const { events } = play([
			{
				method: 'thread/tokenUsage/updated',
				params: {
					threadId: 'thr_1',
					turnId: 'turn_1',
					tokenUsage: { lastTokenUsage: { inputTokens: 12, outputTokens: 4, cachedInputTokens: 3 } },
				},
			},
			{ method: 'item/agentMessage/delta', params: { itemId: 'msg_1', delta: 'Hi' } },
			{ method: 'turn/completed', params: { turn: { id: 'turn_1', status: 'completed', items: [] } } },
		]);
		expect(events[events.length - 1]).toMatchObject({
			type: 'done',
			usage: { inputTokens: 12, outputTokens: 4, cacheReadTokens: 3 },
		});
	});

	it('ignores unrelated notifications', () => {
		const { events, state } = play([
			{ method: 'thread/started', params: { thread: { id: 'thr_1' } } },
		]);
		expect(events).toEqual([]);
		expect(state.parts).toEqual([]);
	});
});

describe('mapCodexServerRequestToChatEvents', () => {
	it('maps command and file approval requests', () => {
		expect(
			mapCodexServerRequestToChatEvents(ASYNC_THREAD, {
				id: 9,
				method: 'item/commandExecution/requestApproval',
				params: { threadId: 'thr_1', turnId: 'turn_1', itemId: 'item_cmd', command: 'rm -rf tmp', cwd: '/repo' },
			})
		).toEqual([
			{
				threadId: ASYNC_THREAD,
				type: 'tool_approval_request',
				approvalId: '9',
				toolName: 'commandExecution',
				command: 'rm -rf tmp',
			},
		]);

		expect(
			mapCodexServerRequestToChatEvents(ASYNC_THREAD, {
				id: 'apr_2',
				method: 'item/fileChange/requestApproval',
				params: { grantRoot: '/repo/src', reason: 'write' },
			})
		).toEqual([
			{
				threadId: ASYNC_THREAD,
				type: 'tool_approval_request',
				approvalId: 'apr_2',
				toolName: 'fileChange',
				path: '/repo/src',
			},
		]);
	});

	it('ignores non-approval server requests and builds respond payloads', () => {
		expect(
			mapCodexServerRequestToChatEvents(ASYNC_THREAD, {
				id: 3,
				method: 'item/tool/requestUserInput',
				params: { threadId: 'thr_1' },
			})
		).toEqual([]);

		expect(codexApprovalDecision(true)).toBe('accept');
		expect(codexApprovalDecision(false)).toBe('decline');
		expect(buildCodexApprovalResponse('item/commandExecution/requestApproval', {}, 'decline')).toEqual({
			decision: 'decline',
		});
		expect(buildCodexApprovalResponse('item/commandExecution/requestApproval', {}, 'cancel')).toEqual({
			decision: 'cancel',
		});
		expect(
			buildCodexApprovalResponse(
				'item/permissions/requestApproval',
				{ permissions: { fileSystem: { write: ['/repo'] } } },
				'accept'
			)
		).toEqual({ permissions: { fileSystem: { write: ['/repo'] } } });
		expect(buildCodexApprovalResponse('item/permissions/requestApproval', {}, 'decline')).toEqual({
			permissions: {},
		});
	});
});

describe('codex settings defaults', () => {
	it('treats a missing enabled flag as true and merges later patches', () => {
		expect(getSettings().codex?.enabled).toBe(true);

		const disabled = patchSettings({ codex: { enabled: false, model: 'gpt-5.1-codex' } });
		expect(disabled.codex).toMatchObject({ enabled: false, model: 'gpt-5.1-codex' });

		const withKey = patchSettings({
			codex: { apiKey: 'sk-test-secret-value', authMethod: 'apikey' } as NonNullable<
				ReturnType<typeof getSettings>['codex']
			>,
		});
		expect(withKey.codex).toMatchObject({
			enabled: false,
			model: 'gpt-5.1-codex',
		});
		expect(JSON.stringify(withKey.codex)).not.toContain('sk-test-secret-value');
		expect(withKey.codex && 'apiKey' in withKey.codex).toBe(false);
		expect(withKey.codex && 'authMethod' in withKey.codex).toBe(false);

		const afterOtherField = patchSettings({ language: 'en' });
		expect(afterOtherField.codex?.model).toBe('gpt-5.1-codex');
		expect(afterOtherField.codex && 'apiKey' in afterOtherField.codex).toBe(false);
	});
});
