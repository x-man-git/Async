import { BrowserWindow } from 'electron';

import { getSettings } from '../settingsStore.js';
import { CodexAppServerClient } from './appServerClient.js';
import { resolveCodexBinary } from './resolveCodexBinary.js';
import type { CodexAccountSnapshot, CodexTurnStartParams } from './appServerProtocol.js';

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
	client.on('notification', (msg) => {
		broadcast('codex:event', { kind: 'notification', message: msg });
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
		state.activeThreadId = null;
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
		await client.initialize();
		state.client = client;
		state.lastError = null;
		try {
			const account = (await client.request('account/read', { refreshToken: false })) as {
				account?: CodexAccountSnapshot | null;
			};
			state.account = account?.account ?? (account as CodexAccountSnapshot) ?? null;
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

/**
 * Prefer explicit API key, then settings.openAI.apiKey / OPENAI_API_KEY.
 * ChatGPT browser / device-code login is intentionally not locked in here.
 */
export function resolveCodexApiKey(explicit?: string | null): string | null {
	const fromArg = explicit?.trim();
	if (fromArg) return fromArg;
	const settings = getSettings();
	const fromSettings = settings.openAI?.apiKey?.trim();
	if (fromSettings) return fromSettings;
	const fromEnv = process.env.OPENAI_API_KEY?.trim();
	return fromEnv || null;
}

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
		const account = (await client.request('account/read', { refreshToken: false })) as {
			account?: CodexAccountSnapshot | null;
		};
		state.account = account?.account ?? (account as CodexAccountSnapshot) ?? null;
	} catch {
		state.account = { authMode: 'apikey' };
	}
	state.lastError = null;
	broadcast('codex:status', getCodexHostStatus());
	return getCodexHostStatus();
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
	return { turnId: result?.turn?.id ?? null, turn: result.turn ?? result };
}

export async function respondCodexServerRequest(
	id: string | number,
	result: unknown
): Promise<{ ok: true }> {
	const client = state.client;
	if (!client) {
		throw new Error('codex app-server is not running');
	}
	client.respond(id, result);
	return { ok: true };
}

export async function stopCodexAppServer(): Promise<CodexHostStatus> {
	const client = state.client;
	state.client = null;
	state.account = null;
	state.activeThreadId = null;
	if (client) {
		await client.stop().catch(() => undefined);
	}
	broadcast('codex:status', getCodexHostStatus());
	return getCodexHostStatus();
}

export async function disposeCodexAppServer(): Promise<void> {
	await stopCodexAppServer();
}
