/**
 * Pure mapping from Codex App Server notifications / approval requests
 * onto the chat events `useStreamingChat` already renders.
 * No process, IPC, or settings access — safe to unit test with fixtures.
 */

import type { AgentAssistantPart, AgentAssistantToolPart } from '../../src/agentStructuredMessage.js';
import { stringifyAgentAssistantPayload } from '../../src/agentStructuredMessage.js';

const RESULT_CHAR_CAP = 100_000;

export type CodexTurnUsage = {
	inputTokens?: number;
	outputTokens?: number;
	cacheReadTokens?: number;
	cacheWriteTokens?: number;
};

export type AsyncCodexChatEvent =
	| { threadId: string; type: 'delta'; text: string }
	| { threadId: string; type: 'thinking_delta'; text: string }
	| { threadId: string; type: 'tool_call'; name: string; args: string; toolCallId: string }
	| { threadId: string; type: 'tool_result'; name: string; result: string; success: boolean; toolCallId: string }
	| { threadId: string; type: 'tool_progress'; name: string; phase: string; detail?: string }
	| { threadId: string; type: 'tool_input_delta'; name: string; partialJson: string; index: number }
	| {
			threadId: string;
			type: 'tool_approval_request';
			approvalId: string;
			toolName: string;
			command?: string;
			path?: string;
	  }
	| { threadId: string; type: 'done'; text: string; usage?: CodexTurnUsage }
	| { threadId: string; type: 'error'; message: string };

export type CodexTurnEndStatus = 'completed' | 'interrupted' | 'failed';

export type CodexChatMapState = {
	parts: AgentAssistantPart[];
	textByItem: Record<string, string>;
	reasoningByItem: Record<string, string>;
	announcedTools: Record<string, true>;
	finishedTools: Record<string, true>;
	anonSeq: number;
	pendingError?: string;
	usage?: CodexTurnUsage;
};

export type CodexNotificationMapResult = {
	events: AsyncCodexChatEvent[];
	state: CodexChatMapState;
	turnEnded?: { status: CodexTurnEndStatus; errorMessage?: string };
};

const TOOL_ITEM_TYPES = new Set([
	'commandExecution',
	'fileChange',
	'mcpToolCall',
	'collabToolCall',
	'webSearch',
	'imageView',
]);

const TEXT_ITEM_TYPES = new Set(['agentMessage', 'plan']);

export function createCodexChatMapState(): CodexChatMapState {
	return {
		parts: [],
		textByItem: {},
		reasoningByItem: {},
		announcedTools: {},
		finishedTools: {},
		anonSeq: 0,
	};
}

export function codexTranscriptFromState(state: CodexChatMapState): string {
	if (state.parts.length === 0) {
		return '';
	}
	return stringifyAgentAssistantPayload({ _asyncAssistant: 1, v: 1, parts: state.parts });
}

/** threadId / turnId carried on a notification, when the server included them. */
export function codexNotificationScope(params: unknown): { threadId?: string; turnId?: string } {
	const rec = asRecord(params);
	if (!rec) {
		return {};
	}
	const turn = asRecord(rec.turn);
	const threadId = readString(rec.threadId) ?? readString(turn?.threadId);
	const turnId = readString(rec.turnId) ?? readString(turn?.id);
	return {
		...(threadId ? { threadId } : {}),
		...(turnId ? { turnId } : {}),
	};
}

/**
 * Convert one Codex notification into zero or more Async chat events.
 * `state` accumulates assistant text, tool rows, and token usage across the turn.
 */
export function mapCodexNotificationToChatEvents(
	asyncThreadId: string,
	notification: { method: string; params?: unknown },
	state: CodexChatMapState
): CodexNotificationMapResult {
	const method = notification.method;
	const params = notification.params;
	const rec = asRecord(params) ?? {};

	if (method === 'thread/tokenUsage/updated') {
		const usage = readUsage(params);
		if (!usage) {
			return { events: [], state };
		}
		return { events: [], state: { ...state, usage: { ...state.usage, ...usage } } };
	}

	if (method === 'error') {
		const message = errorText(rec.error) || errorText(params) || 'Codex error';
		return { events: [], state: { ...state, pendingError: message } };
	}

	if (method === 'item/agentMessage/delta' || method === 'item/plan/delta') {
		const piece = readString(rec.delta) ?? readString(rec.text) ?? '';
		if (!piece) {
			return { events: [], state };
		}
		const itemId = readString(rec.itemId) ?? `${method}:delta`;
		const applied = appendAgentText(state, itemId, piece, false);
		if (!applied.emitted) {
			return { events: [], state };
		}
		return {
			events: [{ threadId: asyncThreadId, type: 'delta', text: applied.emitted }],
			state: applied.state,
		};
	}

	if (method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') {
		const piece = readString(rec.delta) ?? readString(rec.text) ?? '';
		if (!piece) {
			return { events: [], state };
		}
		const itemId = readString(rec.itemId) ?? `${method}:delta`;
		const applied = appendReasoning(state, itemId, piece, false);
		if (!applied.emitted) {
			return { events: [], state };
		}
		return {
			events: [{ threadId: asyncThreadId, type: 'thinking_delta', text: applied.emitted }],
			state: applied.state,
		};
	}

	if (method.endsWith('/inputDelta') && typeof rec.partialJson === 'string') {
		const itemId = readString(rec.itemId) ?? '';
		const name =
			readString(rec.name) ??
			(itemId ? toolNameForItem(state, itemId) : undefined) ??
			'tool';
		const index = typeof rec.index === 'number' && Number.isFinite(rec.index) ? rec.index : 0;
		return {
			events: [
				{
					threadId: asyncThreadId,
					type: 'tool_input_delta',
					name,
					partialJson: rec.partialJson,
					index,
				},
			],
			state,
		};
	}

	if (
		method === 'item/commandExecution/outputDelta' ||
		method === 'item/fileChange/outputDelta' ||
		method === 'item/mcpToolCall/progress'
	) {
		const detail =
			readString(rec.delta) ??
			readString(rec.message) ??
			readString(rec.text) ??
			'';
		if (!detail) {
			return { events: [], state };
		}
		const itemId = readString(rec.itemId) ?? '';
		const name =
			(itemId ? toolNameForItem(state, itemId) : undefined) ?? defaultProgressName(method);
		return {
			events: [
				{
					threadId: asyncThreadId,
					type: 'tool_progress',
					name,
					phase: 'output',
					detail,
				},
			],
			state,
		};
	}

	if (method === 'item/started' || method === 'item/completed') {
		const item = asRecord(rec.item);
		if (!item) {
			return { events: [], state };
		}
		return applyThreadItem(asyncThreadId, state, item, method === 'item/completed' ? 'completed' : 'started');
	}

	if (method === 'turn/completed') {
		return applyTurnCompleted(asyncThreadId, state, params);
	}

	return { events: [], state };
}

export function mapCodexServerRequestToChatEvents(
	asyncThreadId: string,
	request: { id: string | number; method: string; params?: unknown }
): AsyncCodexChatEvent[] {
	if (!request.method.includes('requestApproval')) {
		return [];
	}
	const params = asRecord(request.params) ?? {};
	const command = commandLine(params.command);
	const path = approvalPath(request.method, params);
	return [
		{
			threadId: asyncThreadId,
			type: 'tool_approval_request',
			approvalId: String(request.id),
			toolName: approvalToolName(request.method, params),
			...(command ? { command } : {}),
			...(path ? { path } : {}),
		},
	];
}

/** Body for `client.respond` after the existing agent approval IPC resolves. */
export function buildCodexApprovalResponse(
	method: string,
	params: unknown,
	decision: 'accept' | 'acceptForSession' | 'decline' | 'cancel'
): Record<string, unknown> {
	if (method.includes('permissions/requestApproval')) {
		if (decision === 'decline' || decision === 'cancel') {
			return { permissions: {} };
		}
		const requested = asRecord(asRecord(params)?.permissions) ?? {};
		return {
			permissions: requested,
			...(decision === 'acceptForSession' ? { scope: 'session' } : {}),
		};
	}
	return { decision };
}

export function codexApprovalDecision(approved: boolean): 'accept' | 'decline' {
	return approved ? 'accept' : 'decline';
}

function applyTurnCompleted(
	asyncThreadId: string,
	state: CodexChatMapState,
	params: unknown
): CodexNotificationMapResult {
	const turn = asRecord(asRecord(params)?.turn);
	const statusRaw = readString(turn?.status)?.toLowerCase() ?? 'completed';
	let status: CodexTurnEndStatus = 'completed';
	if (statusRaw === 'failed' || statusRaw === 'error') {
		status = 'failed';
	} else if (statusRaw === 'interrupted' || statusRaw === 'cancelled' || statusRaw === 'canceled') {
		status = 'interrupted';
	}

	let next = state;
	const events: AsyncCodexChatEvent[] = [];
	const items = Array.isArray(turn?.items) ? turn.items : [];
	for (const raw of items) {
		const item = asRecord(raw);
		if (!item) {
			continue;
		}
		const applied = applyThreadItem(asyncThreadId, next, item, 'completed');
		next = applied.state;
		events.push(...applied.events);
	}

	if (status === 'failed') {
		const message =
			errorText(turn?.error) ||
			next.pendingError ||
			state.pendingError ||
			'Codex turn failed';
		events.push({ threadId: asyncThreadId, type: 'error', message });
		return {
			events,
			state: { ...next, pendingError: message },
			turnEnded: { status, errorMessage: message },
		};
	}

	const done: AsyncCodexChatEvent = {
		threadId: asyncThreadId,
		type: 'done',
		text: codexTranscriptFromState(next),
		...(next.usage ? { usage: next.usage } : {}),
	};
	events.push(done);
	return { events, state: next, turnEnded: { status } };
}

function applyThreadItem(
	asyncThreadId: string,
	state: CodexChatMapState,
	item: Record<string, unknown>,
	phase: 'started' | 'completed'
): CodexNotificationMapResult {
	const type = readString(item.type) ?? readString(item.itemType) ?? '';
	const identified = identifyItem(state, item, type || 'item');
	let next = identified.state;
	const itemId = identified.id;

	if (type === 'reasoning') {
		const text = reasoningPlainText(item);
		if (!text) {
			return { events: [], state: next };
		}
		const applied = appendReasoning(next, itemId, text, true);
		if (!applied.emitted) {
			return { events: [], state: next };
		}
		return {
			events: [{ threadId: asyncThreadId, type: 'thinking_delta', text: applied.emitted }],
			state: applied.state,
		};
	}

	if (TEXT_ITEM_TYPES.has(type)) {
		const text = readString(item.text) ?? '';
		if (!text) {
			return { events: [], state: next };
		}
		const applied = appendAgentText(next, itemId, text, true);
		if (!applied.emitted) {
			return { events: [], state: next };
		}
		return {
			events: [{ threadId: asyncThreadId, type: 'delta', text: applied.emitted }],
			state: applied.state,
		};
	}

	if (!TOOL_ITEM_TYPES.has(type)) {
		return { events: [], state: next };
	}

	const name = toolNameForItemType(type, item);
	const args = toolArgsForItem(type, item);
	const events: AsyncCodexChatEvent[] = [];

	if (!next.announcedTools[itemId]) {
		next = {
			...next,
			announcedTools: { ...next.announcedTools, [itemId]: true },
			parts: upsertToolPart(next.parts, itemId, name, args, '', true),
		};
		events.push({
			threadId: asyncThreadId,
			type: 'tool_call',
			name,
			args: JSON.stringify(args),
			toolCallId: itemId,
		});
	} else {
		next = {
			...next,
			parts: upsertToolPart(next.parts, itemId, name, args, undefined, undefined),
		};
	}

	if (phase === 'completed' && !next.finishedTools[itemId]) {
		const result = capText(toolResultText(type, item));
		const success = toolSucceeded(item);
		next = {
			...next,
			finishedTools: { ...next.finishedTools, [itemId]: true },
			parts: upsertToolPart(next.parts, itemId, name, args, result, success),
		};
		events.push({
			threadId: asyncThreadId,
			type: 'tool_result',
			name,
			result,
			success,
			toolCallId: itemId,
		});
	}

	return { events, state: next };
}

function identifyItem(
	state: CodexChatMapState,
	item: Record<string, unknown>,
	type: string
): { state: CodexChatMapState; id: string } {
	const id = readString(item.id);
	if (id) {
		return { state, id };
	}
	const anonSeq = state.anonSeq + 1;
	return { state: { ...state, anonSeq }, id: `${type}:${anonSeq}` };
}

function appendAgentText(
	state: CodexChatMapState,
	itemId: string,
	incoming: string,
	snapshot: boolean
): { state: CodexChatMapState; emitted: string } {
	const prev = state.textByItem[itemId] ?? '';
	const emitted = snapshot ? snapshotSuffix(prev, incoming) : incoming;
	if (!emitted) {
		return { state, emitted: '' };
	}
	const stored = snapshot ? (incoming.startsWith(prev) ? incoming : prev + emitted) : prev + incoming;
	return {
		emitted,
		state: {
			...state,
			parts: appendTextPart(state.parts, emitted),
			textByItem: { ...state.textByItem, [itemId]: stored },
		},
	};
}

function appendReasoning(
	state: CodexChatMapState,
	itemId: string,
	incoming: string,
	snapshot: boolean
): { state: CodexChatMapState; emitted: string } {
	const prev = state.reasoningByItem[itemId] ?? '';
	const emitted = snapshot ? snapshotSuffix(prev, incoming) : incoming;
	if (!emitted) {
		return { state, emitted: '' };
	}
	const stored = snapshot ? (incoming.startsWith(prev) ? incoming : prev + emitted) : prev + incoming;
	return {
		emitted,
		state: {
			...state,
			reasoningByItem: { ...state.reasoningByItem, [itemId]: stored },
		},
	};
}

function snapshotSuffix(prev: string, incoming: string): string {
	if (!incoming) {
		return '';
	}
	if (!prev) {
		return incoming;
	}
	if (incoming.startsWith(prev)) {
		return incoming.slice(prev.length);
	}
	return '';
}

function appendTextPart(parts: AgentAssistantPart[], text: string): AgentAssistantPart[] {
	const next = parts.slice();
	const last = next[next.length - 1];
	if (last?.type === 'text') {
		next[next.length - 1] = { type: 'text', text: last.text + text };
		return next;
	}
	next.push({ type: 'text', text });
	return next;
}

function upsertToolPart(
	parts: AgentAssistantPart[],
	toolUseId: string,
	name: string,
	args: Record<string, unknown>,
	result: string | undefined,
	success: boolean | undefined
): AgentAssistantPart[] {
	const index = parts.findIndex((part) => part.type === 'tool' && part.toolUseId === toolUseId);
	if (index < 0) {
		const created: AgentAssistantToolPart = {
			type: 'tool',
			toolUseId,
			name,
			args,
			result: result ?? '',
			success: success ?? true,
		};
		return [...parts, created];
	}
	const prev = parts[index] as AgentAssistantToolPart;
	const updated: AgentAssistantToolPart = {
		...prev,
		name,
		args: { ...prev.args, ...args },
		...(result !== undefined ? { result } : {}),
		...(success !== undefined ? { success } : {}),
	};
	const next = parts.slice();
	next[index] = updated;
	return next;
}

function toolNameForItem(state: CodexChatMapState, itemId: string): string | undefined {
	for (const part of state.parts) {
		if (part.type === 'tool' && part.toolUseId === itemId) {
			return part.name;
		}
	}
	return undefined;
}

function toolNameForItemType(type: string, item: Record<string, unknown>): string {
	if (type === 'mcpToolCall') {
		const server = readString(item.server);
		const tool = readString(item.tool);
		if (server && tool) {
			return `mcp__${server}__${tool}`;
		}
		return tool || server || 'mcpToolCall';
	}
	if (type === 'collabToolCall') {
		return readString(item.tool) ?? 'collabToolCall';
	}
	return type;
}

function toolArgsForItem(type: string, item: Record<string, unknown>): Record<string, unknown> {
	if (type === 'commandExecution') {
		const command = commandLine(item.command ?? item.cmd);
		const cwd = readString(item.cwd);
		return {
			...(command ? { command } : {}),
			...(cwd ? { cwd } : {}),
		};
	}
	if (type === 'fileChange') {
		const changes = Array.isArray(item.changes) ? item.changes : [];
		const first = asRecord(changes[0]);
		const path = readString(first?.path);
		return {
			...(changes.length > 0 ? { changes } : {}),
			...(path ? { path } : {}),
		};
	}
	if (type === 'mcpToolCall') {
		const server = readString(item.server);
		const tool = readString(item.tool);
		const argumentsValue = item.arguments ?? item.args;
		return {
			...(server ? { server } : {}),
			...(tool ? { tool } : {}),
			...(argumentsValue !== undefined ? { arguments: argumentsValue } : {}),
		};
	}
	if (type === 'webSearch') {
		const query = readString(item.query);
		return query ? { query } : {};
	}
	if (type === 'imageView') {
		const path = readString(item.path);
		return path ? { path } : {};
	}
	if (type === 'collabToolCall') {
		const tool = readString(item.tool);
		const prompt = readString(item.prompt);
		const senderThreadId = readString(item.senderThreadId);
		const receiverThreadId = readString(item.receiverThreadId);
		return {
			...(tool ? { tool } : {}),
			...(prompt ? { prompt } : {}),
			...(senderThreadId ? { senderThreadId } : {}),
			...(receiverThreadId ? { receiverThreadId } : {}),
		};
	}
	return {};
}

function toolResultText(type: string, item: Record<string, unknown>): string {
	if (type === 'commandExecution') {
		const output = firstString(item, ['aggregatedOutput', 'aggregated_output', 'output', 'stdout', 'stderr']);
		if (output) {
			return output;
		}
		const err = errorText(item.error);
		if (err) {
			return err;
		}
		if (typeof item.exitCode === 'number' && item.exitCode !== 0) {
			return `exit ${item.exitCode}`;
		}
		return '';
	}
	if (type === 'fileChange') {
		if (item.changes !== undefined) {
			return JSON.stringify(item.changes);
		}
		return firstString(item, ['output', 'diff']) ?? readString(item.status) ?? '';
	}
	if (type === 'mcpToolCall') {
		const err = errorText(item.error);
		if (err) {
			return err;
		}
		return formatMcpResult(item.result);
	}
	if (type === 'webSearch') {
		return readString(item.query) ?? '';
	}
	if (type === 'imageView') {
		return readString(item.path) ?? '';
	}
	if (item.result !== undefined) {
		return stringifyLoose(item.result);
	}
	if (item.output !== undefined) {
		return stringifyLoose(item.output);
	}
	return '';
}

function toolSucceeded(item: Record<string, unknown>): boolean {
	const status = readString(item.status)?.toLowerCase() ?? '';
	if (
		status === 'failed' ||
		status === 'declined' ||
		status === 'error' ||
		status === 'cancelled' ||
		status === 'canceled'
	) {
		return false;
	}
	if (typeof item.exitCode === 'number' && item.exitCode !== 0) {
		return false;
	}
	if (item.error) {
		return false;
	}
	const result = asRecord(item.result);
	if (result?.isError === true) {
		return false;
	}
	return true;
}

function formatMcpResult(result: unknown): string {
	if (typeof result === 'string') {
		return result;
	}
	const rec = asRecord(result);
	if (!rec) {
		return stringifyLoose(result);
	}
	if (typeof rec.text === 'string') {
		return rec.text;
	}
	if (Array.isArray(rec.content)) {
		const texts = rec.content
			.map((block) => {
				const row = asRecord(block);
				return row && typeof row.text === 'string' ? row.text : '';
			})
			.filter(Boolean);
		if (texts.length > 0) {
			return texts.join('\n');
		}
	}
	return stringifyLoose(result);
}

function approvalToolName(method: string, params: Record<string, unknown>): string {
	if (method.includes('commandExecution')) {
		return 'commandExecution';
	}
	if (method.includes('fileChange')) {
		return 'fileChange';
	}
	if (method.includes('mcpToolCall')) {
		const server = readString(params.server);
		const tool = readString(params.tool);
		if (server && tool) {
			return `mcp__${server}__${tool}`;
		}
		return tool || 'mcpToolCall';
	}
	if (method.includes('permissions')) {
		return 'permissions';
	}
	const tool = readString(params.tool) ?? readString(params.toolName);
	if (tool) {
		return tool;
	}
	const leaf = method.split('/').pop() ?? method;
	return leaf.replace(/requestApproval$/, '') || method;
}

function approvalPath(method: string, params: Record<string, unknown>): string {
	const direct = readString(params.path) ?? readString(params.filePath) ?? readString(params.grantRoot);
	if (direct) {
		return direct;
	}
	const changes = Array.isArray(params.changes) ? params.changes : [];
	const first = asRecord(changes[0]);
	const fromChange = readString(first?.path);
	if (fromChange) {
		return fromChange;
	}
	if (!method.includes('permissions')) {
		return '';
	}
	const permissions = asRecord(params.permissions);
	const fileSystem = asRecord(permissions?.fileSystem);
	const write = Array.isArray(fileSystem?.write) ? fileSystem.write : [];
	return typeof write[0] === 'string' ? write[0] : '';
}

function defaultProgressName(method: string): string {
	if (method.includes('commandExecution')) {
		return 'commandExecution';
	}
	if (method.includes('fileChange')) {
		return 'fileChange';
	}
	if (method.includes('mcpToolCall')) {
		return 'mcpToolCall';
	}
	return 'tool';
}

function reasoningPlainText(item: Record<string, unknown>): string {
	const chunks: string[] = [];
	const push = (value: unknown) => {
		if (typeof value === 'string') {
			if (value) {
				chunks.push(value);
			}
			return;
		}
		if (!Array.isArray(value)) {
			return;
		}
		for (const part of value) {
			if (typeof part === 'string') {
				if (part) {
					chunks.push(part);
				}
				continue;
			}
			const rec = asRecord(part);
			const text = readString(rec?.text);
			if (text) {
				chunks.push(text);
			}
		}
	};
	push(item.summary);
	push(item.content);
	push(item.text);
	return chunks.join('');
}

function readUsage(params: unknown): CodexTurnUsage | null {
	const rec = asRecord(params);
	if (!rec) {
		return null;
	}
	const tokenUsage = asRecord(rec.tokenUsage) ?? asRecord(rec.usage);
	const source = asRecord(tokenUsage?.lastTokenUsage) ?? asRecord(tokenUsage?.totalTokenUsage) ?? tokenUsage ?? rec;
	if (!source) {
		return null;
	}
	const inputTokens = pickNumber(source, ['inputTokens', 'input_tokens']);
	const outputTokens = pickNumber(source, ['outputTokens', 'output_tokens']);
	const cacheReadTokens = pickNumber(source, ['cachedInputTokens', 'cacheReadTokens', 'cached_input_tokens']);
	const cacheWriteTokens = pickNumber(source, ['cacheWriteTokens', 'cache_write_tokens']);
	if (
		inputTokens === undefined &&
		outputTokens === undefined &&
		cacheReadTokens === undefined &&
		cacheWriteTokens === undefined
	) {
		return null;
	}
	return {
		...(inputTokens !== undefined ? { inputTokens } : {}),
		...(outputTokens !== undefined ? { outputTokens } : {}),
		...(cacheReadTokens !== undefined ? { cacheReadTokens } : {}),
		...(cacheWriteTokens !== undefined ? { cacheWriteTokens } : {}),
	};
}

function commandLine(value: unknown): string {
	if (typeof value === 'string') {
		return value;
	}
	if (!Array.isArray(value)) {
		return '';
	}
	return value
		.map((part) => (typeof part === 'string' ? part : ''))
		.filter(Boolean)
		.join(' ');
}

function errorText(value: unknown): string {
	if (typeof value === 'string') {
		return value.trim();
	}
	const rec = asRecord(value);
	if (!rec) {
		return '';
	}
	return readString(rec.message)?.trim() ?? readString(rec.error)?.trim() ?? '';
}

function firstString(item: Record<string, unknown>, keys: string[]): string | undefined {
	for (const key of keys) {
		const value = readString(item[key]);
		if (value) {
			return value;
		}
	}
	return undefined;
}

function pickNumber(item: Record<string, unknown>, keys: string[]): number | undefined {
	for (const key of keys) {
		const value = item[key];
		if (typeof value === 'number' && Number.isFinite(value)) {
			return value;
		}
	}
	return undefined;
}

function capText(value: string): string {
	if (value.length <= RESULT_CHAR_CAP) {
		return value;
	}
	return `${value.slice(0, RESULT_CHAR_CAP)}\n... (truncated)`;
}

function stringifyLoose(value: unknown): string {
	if (typeof value === 'string') {
		return value;
	}
	if (value == null) {
		return '';
	}
	try {
		return JSON.stringify(value);
	} catch {
		return String(value);
	}
}

function readString(value: unknown): string | undefined {
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return null;
	}
	return value as Record<string, unknown>;
}
