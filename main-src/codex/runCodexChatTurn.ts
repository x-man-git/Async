/**
 * One Async agent/plan turn driven by Codex App Server.
 * The caller has already appended the user message. This module emits the
 * existing `async-shell:chat` events and persists the assistant transcript.
 */

import { resolveUsageStatsDataDir, getSettings } from '../settingsStore.js';
import {
	accumulateTokenUsage,
	appendMessage,
	incrementThreadAgentToolCallCount,
	updateLastAssistant,
} from '../threadStore.js';
import { queueExtractMemories } from '../services/extractMemories/extractMemories.js';
import { recordTokenUsageEvent } from '../workspaceUsageStats.js';
import {
	bindAsyncThread,
	ensureCodexAppServer,
	getCodexClient,
	getCodexHostStatus,
	getCodexThreadId,
	interruptCodexTurn,
	loginCodexWithApiKey,
	noteCodexActiveTurn,
	startCodexThread,
	startCodexTurn,
	subscribeCodexClient,
	unbindAsyncThread,
	type CodexServerRequest,
} from './appServerHost.js';
import {
	buildCodexApprovalResponse,
	codexNotificationScope,
	codexTranscriptFromState,
	createCodexChatMapState,
	mapCodexNotificationToChatEvents,
	mapCodexServerRequestToChatEvents,
	type AsyncCodexChatEvent,
	type CodexChatMapState,
	type CodexTurnUsage,
} from './codexChatEvents.js';
import type { JsonRpcNotification } from './appServerProtocol.js';

const INTERRUPT_GRACE_MS = 8_000;

export class CodexUnavailableError extends Error {
	readonly code = 'CODEX_UNAVAILABLE' as const;

	constructor(message: string) {
		super(message);
		this.name = 'CodexUnavailableError';
	}
}

const CODEX_INSTALL_HINT =
	'Codex App Server is not available. Install the Codex CLI so `codex` is on PATH (or set ASYNC_CODEX_BIN) and configure an API key (settings.codex.apiKey, OpenAI settings, or OPENAI_API_KEY). Set settings.codex.fallbackToLegacy to true to use the built-in agent when the CLI is missing.';

export function isCodexUnavailableError(err: unknown): err is CodexUnavailableError {
	return err instanceof CodexUnavailableError || (err instanceof Error && err.name === 'CodexUnavailableError');
}

export function isMissingCodexBinaryError(err: unknown): boolean {
	if (err && typeof err === 'object' && 'code' in err && (err as { code?: unknown }).code === 'ENOENT') {
		return true;
	}
	const message = err instanceof Error ? err.message : String(err ?? '');
	return /ENOENT|spawn\s+\S*codex|codex:\s*not found|command not found/i.test(message);
}

export type RunCodexChatTurnParams = {
	threadId: string;
	/** User text for this turn. The caller already persisted the user message. */
	userText: string;
	workspaceRoot: string | null;
	mode: 'agent' | 'plan';
	modelSelection: string;
	signal: AbortSignal;
	send: (event: AsyncCodexChatEvent) => void;
	approvalWaiters: Map<string, (approved: boolean) => void>;
};

type PendingApproval = {
	id: CodexServerRequest['id'];
	method: string;
	params: unknown;
};

export async function runCodexChatTurn(params: RunCodexChatTurnParams): Promise<void> {
	const text = params.userText.trim();
	if (!text) {
		throw new Error('Codex turn requires user text');
	}
	try {
		await ensureCodexTurnAuth();
	} catch (err) {
		throw normalizeStartupError(err);
	}

	let settled = false;
	try {
		await driveCodexTurn(params, text, () => settled, (next) => {
			settled = next;
		});
	} catch (err) {
		if (settled) {
			return;
		}
		const message = err instanceof Error ? err.message : String(err);
		persistCodexError(params.threadId, message);
		safeSend(params, { threadId: params.threadId, type: 'error', message });
	}
}

async function ensureCodexTurnAuth(): Promise<void> {
	const settings = getSettings();
	const method = settings.codex?.authMethod ?? 'apikey';
	if (method === 'apikey') {
		await loginCodexWithApiKey(settings.codex?.apiKey);
		return;
	}
	await ensureCodexAppServer();
	const mode = getCodexHostStatus().account?.authMode;
	if (mode === 'chatgpt' || mode === 'apikey') {
		return;
	}
	throw new Error(
		method === 'chatgptDeviceCode'
			? 'Codex is not signed in. Start device-code login (codex:loginDeviceCode), enter the user code, then send the message again.'
			: 'Codex is not signed in. Start ChatGPT login (codex:loginChatGpt), finish the browser flow, then send the message again.'
	);
}

function normalizeStartupError(err: unknown): Error {
	if (isCodexUnavailableError(err)) {
		return err;
	}
	if (isMissingCodexBinaryError(err)) {
		return new CodexUnavailableError(CODEX_INSTALL_HINT);
	}
	return err instanceof Error ? err : new Error(String(err));
}

async function driveCodexTurn(
	params: RunCodexChatTurnParams,
	text: string,
	isSettled: () => boolean,
	setSettled: (value: boolean) => void
): Promise<void> {
	const settings = getSettings();
	const model = settings.codex?.model?.trim() || undefined;
	const cwd = params.workspaceRoot?.trim() || undefined;
	let codexThreadId = await ensureMappedThread(params.threadId, cwd, model);
	let turnId: string | null = null;
	let state: CodexChatMapState = createCodexChatMapState();
	const pending = new Map<string, PendingApproval>();
	let unsubscribe = () => {};
	let abortTimer: ReturnType<typeof setTimeout> | undefined;

	const dropPending = (decision: 'cancel' | null) => {
		for (const [approvalId, entry] of pending) {
			params.approvalWaiters.delete(approvalId);
			if (decision) {
				respondApproval(entry, decision);
			}
		}
		pending.clear();
	};

	const finish = () => {
		if (isSettled()) {
			return;
		}
		setSettled(true);
		if (abortTimer) {
			clearTimeout(abortTimer);
		}
		params.signal.removeEventListener('abort', onAbort);
		dropPending(null);
		unsubscribe();
	};

	const emitTerminal = (event: AsyncCodexChatEvent) => {
		if (isSettled()) {
			return;
		}
		if (event.type === 'done') {
			persistCodexSuccess(params, event.text, event.usage);
		} else if (event.type === 'error') {
			persistCodexError(params.threadId, event.message);
		}
		safeSend(params, event);
		finish();
	};

	const onAbort = () => {
		if (turnId) {
			void interruptCodexTurn(codexThreadId, turnId).catch(() => undefined);
		}
		dropPending('cancel');
		if (!abortTimer) {
			abortTimer = setTimeout(() => {
				if (isSettled()) {
					return;
				}
				emitTerminal({
					threadId: params.threadId,
					type: 'done',
					text: codexTranscriptFromState(state),
					...(state.usage ? { usage: state.usage } : {}),
				});
			}, INTERRUPT_GRACE_MS);
		}
	};

	await new Promise<void>((resolve) => {
		try {
			unsubscribe = subscribeCodexClient({
				onNotification: (msg) => {
					handleNotification(msg);
				},
				onServerRequest: (req) => {
					handleServerRequest(req);
				},
				onExit: () => {
					if (isSettled()) {
						return;
					}
					emitTerminal({
						threadId: params.threadId,
						type: 'error',
						message: 'Codex App Server exited before the turn finished.',
					});
					resolve();
				},
				onError: (err) => {
					if (isSettled()) {
						return;
					}
					emitTerminal({
						threadId: params.threadId,
						type: 'error',
						message: err.message || 'Codex App Server error',
					});
					resolve();
				},
			});
		} catch (err) {
			emitTerminal({
				threadId: params.threadId,
				type: 'error',
				message: err instanceof Error ? err.message : String(err),
			});
			resolve();
			return;
		}

		if (params.signal.aborted) {
			onAbort();
		} else {
			params.signal.addEventListener('abort', onAbort, { once: true });
		}

		void (async () => {
			try {
				const started = await startTurnResilient(params.threadId, text, cwd, model, (id) => {
					codexThreadId = id;
				});
				if (started.turnId) {
					turnId = started.turnId;
					noteCodexActiveTurn(codexThreadId, started.turnId);
				}
				if (params.signal.aborted && turnId) {
					await interruptCodexTurn(codexThreadId, turnId).catch(() => undefined);
				}
			} catch (err) {
				if (!isSettled()) {
					emitTerminal({
						threadId: params.threadId,
						type: 'error',
						message: err instanceof Error ? err.message : String(err),
					});
				}
				resolve();
			}
		})();

		function handleNotification(msg: JsonRpcNotification): void {
			if (isSettled()) {
				return;
			}
			const scope = codexNotificationScope(msg.params);
			if (scope.threadId && scope.threadId !== codexThreadId) {
				return;
			}
			if (turnId && scope.turnId && scope.turnId !== turnId) {
				return;
			}
			if (!turnId && scope.turnId && (!scope.threadId || scope.threadId === codexThreadId)) {
				turnId = scope.turnId;
				noteCodexActiveTurn(codexThreadId, scope.turnId);
			}
			const mapped = mapCodexNotificationToChatEvents(params.threadId, msg, state);
			state = mapped.state;
			for (const event of mapped.events) {
				if (event.type === 'tool_result') {
					try {
						incrementThreadAgentToolCallCount(params.threadId);
					} catch {
						/* thread may not be on disk in tests */
					}
				}
				if (event.type === 'done' || event.type === 'error') {
					emitTerminal(event);
					resolve();
					return;
				}
				safeSend(params, event);
			}
		}

		function handleServerRequest(req: CodexServerRequest): void {
			if (isSettled() || !req.method.includes('requestApproval')) {
				return;
			}
			const scope = codexNotificationScope(req.params);
			if (scope.threadId && scope.threadId !== codexThreadId) {
				return;
			}
			if (turnId && scope.turnId && scope.turnId !== turnId) {
				return;
			}
			const events = mapCodexServerRequestToChatEvents(params.threadId, req);
			for (const event of events) {
				if (event.type !== 'tool_approval_request') {
					continue;
				}
				const approvalId = event.approvalId;
				pending.set(approvalId, { id: req.id, method: req.method, params: req.params });
				const onDecision = (approved: boolean, acceptForSession?: boolean) => {
					const entry = pending.get(approvalId);
					pending.delete(approvalId);
					if (!entry) {
						return;
					}
					const decision = !approved ? 'decline' : acceptForSession ? 'acceptForSession' : 'accept';
					respondApproval(entry, decision);
				};
				params.approvalWaiters.set(approvalId, onDecision as (approved: boolean) => void);
				safeSend(params, event);
				if (params.signal.aborted) {
					const entry = pending.get(approvalId);
					pending.delete(approvalId);
					params.approvalWaiters.delete(approvalId);
					if (entry) {
						respondApproval(entry, 'cancel');
					}
				}
			}
		}
	});
}

async function ensureMappedThread(
	asyncThreadId: string,
	cwd: string | undefined,
	model: string | undefined
): Promise<string> {
	const existing = getCodexThreadId(asyncThreadId);
	if (existing) {
		bindAsyncThread(asyncThreadId, existing);
		return existing;
	}
	const started = await startCodexThread({ cwd, model });
	bindAsyncThread(asyncThreadId, started.threadId);
	return started.threadId;
}

async function startTurnResilient(
	asyncThreadId: string,
	text: string,
	cwd: string | undefined,
	model: string | undefined,
	onThread: (codexThreadId: string) => void
): Promise<{ turnId: string | null }> {
	let codexThreadId = getCodexThreadId(asyncThreadId);
	if (!codexThreadId) {
		throw new Error('Codex thread was not started');
	}
	try {
		return await startCodexTurn({ threadId: codexThreadId, text, cwd, model });
	} catch (err) {
		if (!isStaleThreadError(err)) {
			throw err;
		}
		unbindAsyncThread(asyncThreadId);
		const started = await startCodexThread({ cwd, model });
		bindAsyncThread(asyncThreadId, started.threadId);
		codexThreadId = started.threadId;
		onThread(codexThreadId);
		return await startCodexTurn({ threadId: codexThreadId, text, cwd, model });
	}
}

function isStaleThreadError(err: unknown): boolean {
	const message = err instanceof Error ? err.message : String(err ?? '');
	return /thread/i.test(message) && /not found|unknown|missing|invalid|closed|no such/i.test(message);
}

function respondApproval(
	entry: PendingApproval,
	decision: 'accept' | 'acceptForSession' | 'decline' | 'cancel'
): void {
	const client = getCodexClient();
	if (!client) {
		return;
	}
	try {
		client.respond(entry.id, buildCodexApprovalResponse(entry.method, entry.params, decision));
	} catch (err) {
		console.warn('[codex] approval respond failed:', err instanceof Error ? err.message : err);
	}
}

function persistCodexSuccess(params: RunCodexChatTurnParams, text: string, usage: CodexTurnUsage | undefined): void {
	try {
		updateLastAssistant(params.threadId, text);
		accumulateTokenUsage(params.threadId, usage?.inputTokens, usage?.outputTokens);
	} catch (err) {
		console.warn('[codex] persist assistant failed:', err instanceof Error ? err.message : err);
	}
	try {
		recordTokenUsageEvent(resolveUsageStatsDataDir(getSettings()), {
			modelId: params.modelSelection,
			mode: params.mode,
			input: usage?.inputTokens,
			output: usage?.outputTokens,
			cacheRead: usage?.cacheReadTokens,
			cacheWrite: usage?.cacheWriteTokens,
		});
	} catch {
		/* stats are best-effort */
	}
	try {
		queueExtractMemories({
			threadId: params.threadId,
			workspaceRoot: params.workspaceRoot,
			settings: getSettings(),
			modelSelection: params.modelSelection,
		});
	} catch {
		/* memory extraction is best-effort */
	}
}

function persistCodexError(threadId: string, message: string): void {
	try {
		const prefix = getSettings().language === 'en' ? 'Error: ' : '错误：';
		appendMessage(threadId, { role: 'assistant', content: `${prefix}${message}` });
	} catch (err) {
		console.warn('[codex] persist error failed:', err instanceof Error ? err.message : err);
	}
}

function safeSend(params: RunCodexChatTurnParams, event: AsyncCodexChatEvent): void {
	try {
		params.send(event);
	} catch {
		/* window may be gone */
	}
}
