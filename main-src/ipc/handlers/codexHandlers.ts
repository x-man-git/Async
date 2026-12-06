import { ipcMain } from 'electron';

import {
	ensureCodexAppServer,
	getCodexHostStatus,
	cancelCodexLogin,
	loginCodexWithApiKey,
	loginCodexWithChatGpt,
	loginCodexWithDeviceCode,
	respondCodexServerRequest,
	startCodexThread,
	startCodexTurn,
	stopCodexAppServer,
} from '../../codex/appServerHost.js';

/**
 * Codex App Server IPC — desktop UI talks to app-server through main, not the CLI TUI.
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

	ipcMain.handle('codex:loginApiKey', async (_event, rawKey: unknown) => {
		try {
			const key = typeof rawKey === 'string' ? rawKey : null;
			const status = await loginCodexWithApiKey(key);
			return { ok: true as const, status };
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:loginChatGpt', async () => {
		try {
			const started = await loginCodexWithChatGpt();
			return { ok: true as const, ...started };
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
			const started = await loginCodexWithDeviceCode();
			return { ok: true as const, ...started };
		} catch (err) {
			return {
				ok: false as const,
				error: err instanceof Error ? err.message : String(err),
				status: getCodexHostStatus(),
			};
		}
	});

	ipcMain.handle('codex:loginCancel', async (_event, raw: unknown) => {
		try {
			const loginId =
				typeof raw === 'string'
					? raw
					: raw && typeof raw === 'object' && typeof (raw as { loginId?: unknown }).loginId === 'string'
						? (raw as { loginId: string }).loginId
						: undefined;
			const status = await cancelCodexLogin(loginId);
			return { ok: true as const, status };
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
