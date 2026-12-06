import { BrowserWindow } from 'electron';

import { getSettings } from '../settingsStore.js';
import { CodexAppServerClient } from './appServerClient.js';
import { resolveCodexBinary } from './resolveCodexBinary.js';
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
	pendingLoginId: string | null;
};

const state: HostState = {
	client: null,
	account: null,
	lastError: null,
	activeThreadId: null,
	binaryLabel: 'codex',
	pendingLoginId: null,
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

export type CodexLoginChallenge = {
	type: 'chatgpt' | 'chatgptDeviceCode';
	loginId: string | null;
	/** Browser URL, or the device-code verification URL when that is all the server returned. */
	authUrl: string | null;
	userCode: string | null;
	verificationUrl: string | null;
};

function resetCodexSessionBindings(): void {
	asyncThreadBindings.clear();
	activeTurnByCodexThread.clear();
	state.activeThreadId = null;
	state.pendingLoginId = null;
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

async function readAccountIntoState(client: CodexAppServerClient): Promise<void> {
	try {
		const result = await client.request('account/read', { refreshToken: false });
		state.account = coerceAccountSnapshot(result);
	} catch {
		/* leave the previous snapshot */
	}
}

function rememberLoginChallenge(result: unknown, fallbackType: CodexLoginChallenge['type']): CodexLoginChallenge {
	const rec = asRecord(result) ?? {};
	const loginId = typeof rec.loginId === 'string' ? rec.loginId : null;
	const authUrl = typeof rec.authUrl === 'string' ? rec.authUrl : null;
	const verificationUrl = typeof rec.verificationUrl === 'string' ? rec.verificationUrl : null;
	const userCode = typeof rec.userCode === 'string' ? rec.userCode : null;
	const type =
		rec.type === 'chatgpt' || rec.type === 'chatgptDeviceCode' ? rec.type : fallbackType;
	if (loginId) {
		state.pendingLoginId = loginId;
	}
	return {
		type,
		loginId,
		authUrl: authUrl ?? verificationUrl,
		userCode,
		verificationUrl,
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
	if (msg.method === 'account/login/completed') {
		state.pendingLoginId = null;
		const client = state.client;
		if (client) {
			void readAccountIntoState(client)
				.then(() => {
					broadcast('codex:status', getCodexHostStatus());
				})
				.catch(() => undefined);
		}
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
 * Ensure app-server is running and initialized. Auth is applied separately
 * so the product can offer BYOK (API key) alongside ChatGPT sign-in later.
 */
export async function ensureCodexAppServer(): Promise<CodexHostStatus> {
	if (state.client?.isInitialized) {
		return getCodexHostStatus();
	}
	const { command, argsPrefix } = resolveCodexBinary();
	state.binaryLabel = argsPrefix[0] ?? command;
	const client = new CodexAppServerClient({
		command,
		args: [...argsPrefix, 'app-server'],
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

export type CodexApiKeySources = {
	codex?: { apiKey?: string | null } | null;
	openAI?: { apiKey?: string | null } | null;
};

/**
 * Prefer an explicit key, then settings.codex.apiKey (BYOK), then
 * settings.openAI.apiKey, then OPENAI_API_KEY. ChatGPT login is not required.
 */
export function pickCodexApiKey(
	explicit: string | null | undefined,
	settings: CodexApiKeySources | null | undefined,
	envValue: string | null | undefined
): string | null {
	const fromArg = explicit?.trim();
	if (fromArg) return fromArg;
	const fromCodex = settings?.codex?.apiKey?.trim();
	if (fromCodex) return fromCodex;
	const fromOpenAI = settings?.openAI?.apiKey?.trim();
	if (fromOpenAI) return fromOpenAI;
	const fromEnv = envValue?.trim();
	return fromEnv || null;
}

export function resolveCodexApiKey(explicit?: string | null): string | null {
	return pickCodexApiKey(explicit, getSettings(), process.env.OPENAI_API_KEY);
}

export type CodexLoginStartResult = {
	status: CodexHostStatus;
	type: string;
	loginId?: string;
	authUrl?: string;
	userCode?: string;
	verificationUrl?: string;
};

export async function loginCodexWithApiKey(apiKey?: string | null): Promise<CodexHostStatus> {
	const key = resolveCodexApiKey(apiKey);
	if (!key) {
		throw new Error('No OpenAI API key configured for Codex App Server (BYOK)');
	}
	await ensureCodexAppServer();
	const client = state.client;
	if (!client) {
		throw new Error('codex app-server is not running');
	}
	await client.request('account/login/start', { type: 'apiKey', apiKey: key });
	try {
		state.account = await readAccountSnapshot(client);
	} catch {
		state.account = { authMode: 'apikey' };
	}
	state.lastError = null;
	broadcast('codex:status', getCodexHostStatus());
	return getCodexHostStatus();
}

async function readAccountSnapshot(client: CodexAppServerClient): Promise<CodexAccountSnapshot | null> {
	const account = (await client.request('account/read', { refreshToken: false })) as {
		account?: CodexAccountSnapshot | null;
	};
	return account?.account ?? (account as CodexAccountSnapshot) ?? null;
}

async function startCodexLogin(params: Record<string, unknown>): Promise<CodexLoginStartResult> {
	await ensureCodexAppServer();
	const client = state.client;
	if (!client) {
		throw new Error('codex app-server is not running');
	}
	const raw = await client.request('account/login/start', params);
	const fallbackType = params.type === 'chatgptDeviceCode' ? 'chatgptDeviceCode' : 'chatgpt';
	const challenge = rememberLoginChallenge(raw, fallbackType);
	state.lastError = null;
	broadcast('codex:status', getCodexHostStatus());
	return {
		status: getCodexHostStatus(),
		type: challenge.type,
		loginId: challenge.loginId ?? undefined,
		authUrl: challenge.authUrl ?? undefined,
		userCode: challenge.userCode ?? undefined,
		verificationUrl: challenge.verificationUrl ?? undefined,
	};
}

/** ChatGPT browser login. Returns authUrl for the desktop shell to open. Does not disable BYOK. */
export function loginCodexWithChatGpt(): Promise<CodexLoginStartResult> {
	return startCodexLogin({ type: 'chatgpt' });
}

/** Device-code login. Returns userCode + verificationUrl. Does not disable BYOK. */
export function loginCodexWithDeviceCode(): Promise<CodexLoginStartResult> {
	return startCodexLogin({ type: 'chatgptDeviceCode' });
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
