import { BrowserWindow } from 'electron';

import { CodexAppServerClient } from './appServerClient.js';
import { mergeCodexSpawnEnv, resolveCodexBinary } from './resolveCodexBinary.js';
import type {
	CodexAccountSnapshot,
	CodexTurnStartParams,
	JsonRpcId,
	JsonRpcNotification,
} from './appServerProtocol.js';

export type CodexHostStatus = {
	running: boolean;
	initialized: boolean;
	binary: string;
	account: CodexAccountSnapshot | null;
	lastError: string | null;
	activeThreadId: string | null;
};

type HostState = {
	client: CodexAppServerClient | null;
	account: CodexAccountSnapshot | null;
	lastError: string | null;
	activeThreadId: string | null;
	binaryLabel: string;
};

const state: HostState = {
	client: null,
	account: null,
	lastError: null,
	activeThreadId: null,
	binaryLabel: 'codex',
};

/** Async chat thread id → Codex thread id. Cleared when app-server exits. */
const asyncThreadBindings = new Map<string, string>();
/** Codex thread id → in-flight turn id, used by turn/interrupt. */
const activeTurnByCodexThread = new Map<string, string>();

export type CodexServerRequest = {
	id: JsonRpcId;
	method: string;
	params?: unknown;
};

function resetCodexSessionBindings(): void {
	asyncThreadBindings.clear();
	activeTurnByCodexThread.clear();
	state.activeThreadId = null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return null;
	}
	return value as Record<string, unknown>;
}

function coerceAccountSnapshot(result: unknown): CodexAccountSnapshot | null {
	const rec = asRecord(result);
	if (!rec) {
		return null;
	}
	const inner = 'account' in rec ? rec.account : rec;
	const account = asRecord(inner);
	if (!account) {
		return null;
	}
	const rawType = typeof account.type === 'string' ? account.type : undefined;
	const rawMode = typeof account.authMode === 'string' ? account.authMode : undefined;
	const authMode = rawMode ?? (rawType === 'apiKey' ? 'apikey' : rawType);
	return {
		...account,
		...(authMode ? { authMode } : {}),
	};
}

function observeAccountNotification(msg: JsonRpcNotification): void {
	if (msg.method === 'account/updated') {
		const params = asRecord(msg.params);
		if (params && 'authMode' in params && (params.authMode === null || params.authMode === undefined)) {
			state.account = null;
		} else if (params && typeof params.authMode === 'string') {
			state.account = {
				...(state.account ?? {}),
				authMode: params.authMode,
				...(typeof params.email === 'string' ? { email: params.email } : {}),
				...(params.planType === null || typeof params.planType === 'string' ? { planType: params.planType } : {}),
			};
		}
		broadcast('codex:status', getCodexHostStatus());
	}
}

function broadcast(channel: string, payload: unknown): void {
	for (const win of BrowserWindow.getAllWindows()) {
		if (win.isDestroyed()) continue;
		try {
			win.webContents.send(channel, payload);
		} catch {
			/* ignore */
		}
	}
}

function attachClientListeners(client: CodexAppServerClient): void {
	client.on('notification', (msg: JsonRpcNotification) => {
		broadcast('codex:event', { kind: 'notification', message: msg });
		if (msg.method === 'account/login/completed') {
			const params = asRecord(msg.params);
			if (params?.success === true) {
				state.lastError = null;
				void readAccountSnapshot(client)
					.then((account) => {
						if (account) {
							state.account = account;
						}
						broadcast('codex:status', getCodexHostStatus());
					})
					.catch(() => undefined);
			} else if (typeof params?.error === 'string' && params.error.trim()) {
				state.lastError = params.error;
			}
		}
		observeAccountNotification(msg);
	});
	client.on('serverRequest', (req) => {
		broadcast('codex:event', { kind: 'serverRequest', message: req });
	});
	client.on('stderr', (chunk) => {
		broadcast('codex:event', { kind: 'stderr', chunk });
	});
	client.on('exit', (info) => {
		state.client = null;
		state.account = null;
		resetCodexSessionBindings();
		broadcast('codex:event', { kind: 'exit', ...info });
		broadcast('codex:status', getCodexHostStatus());
	});
	client.on('error', (err: Error) => {
		state.lastError = err.message;
		broadcast('codex:event', { kind: 'error', message: err.message });
		broadcast('codex:status', getCodexHostStatus());
	});
}

export function getCodexHostStatus(): CodexHostStatus {
	return {
		running: !!state.client?.isRunning,
		initialized: !!state.client?.isInitialized,
		binary: state.binaryLabel,
		account: state.account,
		lastError: state.lastError,
		activeThreadId: state.activeThreadId,
	};
}

/**
 * Ensure app-server is running and initialized.
 * The process reads Codex CLI credentials from `~/.codex` (or the OS keyring).
 * Async does not inject an API key.
 */
export async function ensureCodexAppServer(): Promise<CodexHostStatus> {
	if (state.client?.isInitialized) {
		return getCodexHostStatus();
	}
	const { command, argsPrefix, env } = resolveCodexBinary();
	state.binaryLabel = argsPrefix[0] ?? command;
	const client = new CodexAppServerClient({
		command,
		args: [...argsPrefix, 'app-server'],
		env: mergeCodexSpawnEnv(process.env, env),
	});
	attachClientListeners(client);
	try {
		// experimentalApi unlocks chatgptDeviceCode login and richer approval fields.
		await client.initialize({
			capabilities: {
				experimentalApi: true,
			},
		});
		state.client = client;
		state.lastError = null;
		try {
			state.account = await readAccountSnapshot(client);
		} catch {
			state.account = null;
		}
	} catch (err) {
		state.lastError = err instanceof Error ? err.message : String(err);
		await client.stop().catch(() => undefined);
		state.client = null;
		throw err;
	}
	broadcast('codex:status', getCodexHostStatus());
	return getCodexHostStatus();
}

/** True when `account/read` shows a Codex CLI session (ChatGPT, API key, or access token). */
export function isCodexAccountSignedIn(account: CodexAccountSnapshot | null | undefined): boolean {
	if (!account) {
		return false;
	}
	const mode = typeof account.authMode === 'string' ? account.authMode.trim().toLowerCase() : '';
	if (mode && mode !== 'none' && mode !== 'null') {
		return true;
	}
	const email = typeof account.email === 'string' ? account.email.trim() : '';
	if (email) {
		return true;
	}
	const type = typeof account.type === 'string' ? account.type.trim().toLowerCase() : '';
	if (type && type !== 'none') {
		return true;
	}
	const plan = account.planType;
	if (typeof plan === 'string' && plan.trim()) {
		return true;
	}
	return false;
}

async function readAccountSnapshot(client: CodexAppServerClient): Promise<CodexAccountSnapshot | null> {
	const result = await client.request('account/read', { refreshToken: false });
	return coerceAccountSnapshot(result);
}

export async function startCodexThread(params: {
	model?: string;
	cwd?: string;
} = {}): Promise<{ threadId: string; thread: unknown }> {
	await ensureCodexAppServer();
	const client = state.client;
	if (!client) {
		throw new Error('codex app-server is not running');
	}
	const result = (await client.request('thread/start', {
		...(params.model ? { model: params.model } : {}),
		...(params.cwd ? { cwd: params.cwd } : {}),
	})) as { thread?: { id?: string } };
	const threadId = result?.thread?.id;
	if (!threadId) {
		throw new Error('thread/start did not return a thread id');
	}
	state.activeThreadId = threadId;
	broadcast('codex:status', getCodexHostStatus());
	return { threadId, thread: result.thread };
}

export async function startCodexTurn(params: {
	threadId?: string;
	text: string;
	cwd?: string;
	model?: string;
}): Promise<{ turnId: string | null; turn: unknown }> {
	await ensureCodexAppServer();
	const client = state.client;
	if (!client) {
		throw new Error('codex app-server is not running');
	}
	const threadId = params.threadId ?? state.activeThreadId;
	if (!threadId) {
		throw new Error('No active Codex thread — call thread/start first');
	}
	const turnParams: CodexTurnStartParams = {
		threadId,
		input: [{ type: 'text', text: params.text }],
		...(params.cwd ? { cwd: params.cwd } : {}),
		...(params.model ? { model: params.model } : {}),
	};
	const result = (await client.request('turn/start', turnParams)) as { turn?: { id?: string } };
	const turnId = result?.turn?.id ?? null;
	if (turnId) {
		activeTurnByCodexThread.set(threadId, turnId);
	}
	return { turnId, turn: result.turn ?? result };
}

export async function respondCodexServerRequest(
	id: string | number,
	result: unknown,
	error?: { code: number; message: string; data?: unknown }
): Promise<{ ok: true }> {
	const client = state.client;
	if (!client) {
		throw new Error('codex app-server is not running');
	}
	if (error) {
		client.respondError(id, error);
	} else {
		client.respond(id, result);
	}
	return { ok: true };
}

export async function stopCodexAppServer(): Promise<CodexHostStatus> {
	const client = state.client;
	state.client = null;
	state.account = null;
	resetCodexSessionBindings();
	if (client) {
		await client.stop().catch(() => undefined);
	}
	broadcast('codex:status', getCodexHostStatus());
	return getCodexHostStatus();
}

export async function disposeCodexAppServer(): Promise<void> {
	await stopCodexAppServer();
}

export function getCodexClient(): CodexAppServerClient | null {
	return state.client;
}

export function bindAsyncThread(asyncThreadId: string, codexThreadId: string): void {
	if (!asyncThreadId || !codexThreadId) {
		return;
	}
	asyncThreadBindings.set(asyncThreadId, codexThreadId);
	state.activeThreadId = codexThreadId;
}

export function getCodexThreadId(asyncThreadId: string): string | undefined {
	return asyncThreadBindings.get(asyncThreadId);
}

export function unbindAsyncThread(asyncThreadId: string): void {
	asyncThreadBindings.delete(asyncThreadId);
}

export function noteCodexActiveTurn(codexThreadId: string, turnId: string): void {
	if (!codexThreadId || !turnId) {
		return;
	}
	activeTurnByCodexThread.set(codexThreadId, turnId);
}

export async function interruptCodexTurn(threadId: string, turnId?: string | null): Promise<void> {
	const client = state.client;
	if (!client?.isRunning) {
		throw new Error('codex app-server is not running');
	}
	const resolved = (typeof turnId === 'string' && turnId.trim() ? turnId.trim() : activeTurnByCodexThread.get(threadId)) ?? '';
	if (!resolved) {
		throw new Error('No active Codex turn to interrupt');
	}
	await client.request('turn/interrupt', { threadId, turnId: resolved });
}

export function subscribeCodexClient(listener: {
	onNotification?: (msg: JsonRpcNotification) => void;
	onServerRequest?: (req: CodexServerRequest) => void;
	onExit?: (info: { code: number | null; signal: NodeJS.Signals | null }) => void;
	onError?: (err: Error) => void;
}): () => void {
	const client = state.client;
	if (!client) {
		throw new Error('codex app-server is not running');
	}
	const onNotification = (msg: JsonRpcNotification) => {
		listener.onNotification?.(msg);
	};
	const onServerRequest = (req: CodexServerRequest) => {
		listener.onServerRequest?.(req);
	};
	const onExit = (info: { code: number | null; signal: NodeJS.Signals | null }) => {
		listener.onExit?.(info);
	};
	const onError = (err: Error) => {
		listener.onError?.(err);
	};
	client.on('notification', onNotification);
	client.on('serverRequest', onServerRequest);
	client.on('exit', onExit);
	client.on('error', onError);
	return () => {
		client.off('notification', onNotification);
		client.off('serverRequest', onServerRequest);
		client.off('exit', onExit);
		client.off('error', onError);
	};
}
