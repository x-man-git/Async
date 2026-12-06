import { BrowserWindow, ipcMain } from 'electron';

import {
	ensureCodexAppServer,
	getCodexHostStatus,
	respondCodexServerRequest,
	startCodexThread,
	startCodexTurn,
	stopCodexAppServer,
	type CodexHostStatus,
} from '../../codex/appServerHost.js';
import {
	cancelCodexCliLogin,
	getCodexCliLoginStatus,
	redactCodexSecrets,
	runCodexCliLoginApiKey,
	runCodexCliLoginBrowser,
	runCodexCliLoginDeviceAuth,
	runCodexCliLogout,
	type CodexCliLoginStatus,
} from '../../codex/codexCliAuth.js';

/**
 * Codex App Server IPC. Product login goes through the Codex CLI
 * (`codex login` / `codex logout`), which writes `~/.codex` or the OS keyring.
 */
export function registerCodexHandlers(): void {
	ipcMain.handle('codex:status', () => getCodexHostStatus());

	ipcMain.handle('codex:ensure', async () => {
		try {
			const status = await ensureCodexAppServer();
			return { ok: true as const, status };
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:loginStatus', async () => {
		try {
			const login = await getCodexCliLoginStatus();
			return { ok: true as const, login, status: getCodexHostStatus() };
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				login: signedOutLogin(),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:loginApiKey', async (_event, rawKey: unknown) => {
		const key = typeof rawKey === 'string' ? rawKey.trim() : '';
		if (!key) {
			return {
				ok: false as const,
				error: 'Enter an API key to sign in with the Codex CLI.',
				status: getCodexHostStatus(),
			};
		}
		try {
			const result = await runCodexCliLoginApiKey(key);
			return await finishCliAuth(result.ok, result.error, {
				userCode: result.userCode,
				verificationUrl: result.verificationUrl,
			});
		} catch (err) {
			return {
				ok: false as const,
				error: redactCodexSecrets(err instanceof Error ? err.message : String(err), [key]),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:loginChatGpt', async () => {
		try {
			const result = await runCodexCliLoginBrowser({
				onOutput: (update) => publishLoginChallenge(update),
			});
			return await finishCliAuth(result.ok, result.error, {
				userCode: result.userCode,
				verificationUrl: result.verificationUrl,
			});
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:loginDeviceCode', async () => {
		try {
			const result = await runCodexCliLoginDeviceAuth({
				onOutput: (update) => publishLoginChallenge(update),
			});
			return await finishCliAuth(result.ok, result.error, {
				userCode: result.userCode,
				verificationUrl: result.verificationUrl,
			});
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:loginCancel', async () => {
		const cancelled = cancelCodexCliLogin();
		return { ok: true as const, cancelled, status: getCodexHostStatus() };
	});

	ipcMain.handle('codex:logout', async () => {
		try {
			const result = await runCodexCliLogout();
			return await finishCliAuth(result.ok, result.error);
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:threadStart', async (_event, raw: unknown) => {
		try {
			const params =
				raw && typeof raw === 'object'
					? (raw as { model?: string; cwd?: string })
					: {};
			const started = await startCodexThread(params);
			return { ok: true as const, ...started, status: getCodexHostStatus() };
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:turnStart', async (_event, raw: unknown) => {
		try {
			if (!raw || typeof raw !== 'object') {
				throw new Error('turnStart requires { text }');
			}
			const p = raw as { threadId?: string; text?: string; cwd?: string; model?: string };
			if (typeof p.text !== 'string' || !p.text.trim()) {
				throw new Error('turnStart requires non-empty text');
			}
			const started = await startCodexTurn({
				threadId: typeof p.threadId === 'string' ? p.threadId : undefined,
				text: p.text,
				cwd: typeof p.cwd === 'string' ? p.cwd : undefined,
				model: typeof p.model === 'string' ? p.model : undefined,
			});
			return { ok: true as const, ...started, status: getCodexHostStatus() };
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:respondServerRequest', async (_event, raw: unknown) => {
		try {
			if (!raw || typeof raw !== 'object') {
				throw new Error('respondServerRequest requires { id, result }');
			}
			const p = raw as {
				id?: string | number;
				result?: unknown;
				error?: { code?: number; message?: string };
			};
			if (p.id === undefined || p.id === null) {
				throw new Error('respondServerRequest requires id');
			}
			if (p.error && typeof p.error.message === 'string' && p.error.message.trim()) {
				await respondCodexServerRequest(p.id, undefined, {
					code: typeof p.error.code === 'number' ? p.error.code : -32000,
					message: p.error.message,
				});
			} else {
				await respondCodexServerRequest(p.id, p.result);
			}
			return { ok: true as const };
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
			};
		}
	});

	ipcMain.handle('codex:stop', async () => {
		const status = await stopCodexAppServer();
		return { ok: true as const, status };
	});
}

function signedOutLogin(): CodexCliLoginStatus {
	return {
		loggedIn: false,
		method: null,
		summary: 'Not logged in',
		authFilePresent: false,
	};
}

async function finishCliAuth(
	ok: boolean,
	error: string | undefined,
	challenge?: { userCode?: string; verificationUrl?: string }
): Promise<{
	ok: boolean;
	error?: string;
	login: CodexCliLoginStatus;
	status: CodexHostStatus;
	userCode?: string;
	verificationUrl?: string;
}> {
	const login = await getCodexCliLoginStatus().catch(() => signedOutLogin());
	const status = ok ? await refreshRunningCodexHost() : getCodexHostStatus();
	return {
		ok,
		...(error ? { error } : {}),
		login,
		status,
		...(challenge?.userCode ? { userCode: challenge.userCode } : {}),
		...(challenge?.verificationUrl ? { verificationUrl: challenge.verificationUrl } : {}),
	};
}

/** Restart a running app-server so it reloads Codex CLI credentials. */
async function refreshRunningCodexHost(): Promise<CodexHostStatus> {
	if (!getCodexHostStatus().running) {
		return getCodexHostStatus();
	}
	await stopCodexAppServer();
	try {
		return await ensureCodexAppServer();
	} catch {
		return getCodexHostStatus();
	}
}

function publishLoginChallenge(update: { userCode?: string; verificationUrl?: string }): void {
	if (!update.userCode && !update.verificationUrl) {
		return;
	}
	const payload = {
		...(update.userCode ? { userCode: update.userCode } : {}),
		...(update.verificationUrl ? { verificationUrl: update.verificationUrl } : {}),
	};
	for (const win of BrowserWindow.getAllWindows()) {
		if (win.isDestroyed()) {
			continue;
		}
		try {
			win.webContents.send('codex:loginChallenge', payload);
		} catch {
			/* ignore */
		}
	}
}
