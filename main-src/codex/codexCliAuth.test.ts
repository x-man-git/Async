import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	calls: [] as Array<{ command: string; args: string[]; stdin: string }>,
	script: {
		stdout: 'Not logged in\n',
		stderr: '',
		code: 1 as number | null,
		hang: false,
		error: null as NodeJS.ErrnoException | null,
	},
}));

vi.mock('node:child_process', () => ({
	spawn: (command: string, args: string[]) => {
		const child = new EventEmitter() as EventEmitter & {
			stdin: EventEmitter & { write: (chunk: string) => boolean; end: () => void };
			stdout: EventEmitter;
			stderr: EventEmitter;
			killed: boolean;
			kill: () => boolean;
		};
		child.stdout = new EventEmitter();
		child.stderr = new EventEmitter();
		child.stdin = new EventEmitter() as EventEmitter & { write: (chunk: string) => boolean; end: () => void };
		child.killed = false;
		let stdin = '';
		child.stdin.write = (chunk: string) => {
			stdin += String(chunk);
			return true;
		};
		child.stdin.end = () => {
			mocks.calls.push({ command, args: [...args], stdin });
		};
		child.kill = () => {
			child.killed = true;
			queueMicrotask(() => child.emit('exit', null, 'SIGTERM'));
			return true;
		};
		if (!mocks.script.hang) {
			queueMicrotask(() => {
				if (mocks.script.error) {
					child.emit('error', mocks.script.error);
					return;
				}
				if (mocks.script.stdout) {
					child.stdout.emit('data', mocks.script.stdout);
				}
				if (mocks.script.stderr) {
					child.stderr.emit('data', mocks.script.stderr);
				}
				child.emit('exit', mocks.script.code ?? 0, null);
			});
		}
		return child;
	},
}));

import {
	buildCodexCliAuthInvocation,
	cancelCodexCliLogin,
	codexCliAuthArgs,
	getCodexCliLoginStatus,
	parseCodexDeviceAuthOutput,
	parseCodexLoginStatus,
	readCodexAuthPresence,
	runCodexCliLoginApiKey,
	runCodexCliLoginBrowser,
	runCodexCliLogout,
} from './codexCliAuth.js';

const SECRET = 'sk-test-secret-value-123456';

let home: string;
let previousHome: string | undefined;

beforeEach(() => {
	mocks.calls.length = 0;
	mocks.script.stdout = 'Not logged in\n';
	mocks.script.stderr = '';
	mocks.script.code = 1;
	mocks.script.hang = false;
	mocks.script.error = null;
	previousHome = process.env.CODEX_HOME;
	home = mkdtempSync(path.join(tmpdir(), 'async-codex-auth-'));
	process.env.CODEX_HOME = home;
});

afterEach(() => {
	if (previousHome === undefined) {
		delete process.env.CODEX_HOME;
	} else {
		process.env.CODEX_HOME = previousHome;
	}
	rmSync(home, { recursive: true, force: true });
});

describe('codex CLI auth argv', () => {
	it('builds login, device, api-key, status, and logout argv without embedding secrets', () => {
		expect(codexCliAuthArgs('browser')).toEqual(['login']);
		expect(codexCliAuthArgs('device')).toEqual(['login', '--device-auth']);
		expect(codexCliAuthArgs('apiKey')).toEqual(['login', '--with-api-key']);
		expect(codexCliAuthArgs('status')).toEqual(['login', 'status']);
		expect(codexCliAuthArgs('logout')).toEqual(['logout']);

		for (const command of ['browser', 'device', 'apiKey', 'status', 'logout'] as const) {
			const invocation = buildCodexCliAuthInvocation(command);
			expect(invocation.args.slice(-codexCliAuthArgs(command).length)).toEqual(codexCliAuthArgs(command));
			expect(invocation.args.join(' ')).not.toContain(SECRET);
			expect(invocation.command.length).toBeGreaterThan(0);
		}
	});
});

describe('parseCodexLoginStatus', () => {
	it('parses CLI text and JSON without keeping API key material', () => {
		expect(parseCodexLoginStatus('Not logged in\n')).toMatchObject({
			loggedIn: false,
			method: null,
			definitive: true,
		});
		expect(parseCodexLoginStatus('Logged in using ChatGPT\n')).toMatchObject({
			loggedIn: true,
			method: 'chatgpt',
			summary: 'Logged in using ChatGPT',
		});
		const apiStatus = parseCodexLoginStatus(`Logged in using an API key - ${SECRET}`);
		expect(apiStatus).toMatchObject({
			loggedIn: true,
			method: 'api',
			summary: 'Logged in using an API key',
		});
		expect(JSON.stringify(apiStatus)).not.toContain(SECRET);
		expect(parseCodexLoginStatus('{"loggedIn":false}')).toMatchObject({ loggedIn: false, definitive: true });
		expect(parseCodexLoginStatus('{"logged_in":true,"authMode":"chatgpt","OPENAI_API_KEY":"sk-test-secret-value-123456"}')).toMatchObject({
			loggedIn: true,
			method: 'chatgpt',
		});
		expect(
			JSON.stringify(parseCodexLoginStatus('{"logged_in":true,"authMode":"chatgpt","OPENAI_API_KEY":"sk-test-secret-value-123456"}'))
		).not.toContain(SECRET);
	});
});

describe('parseCodexDeviceAuthOutput', () => {
	it('reads the device code and drops secrets from the verification URL', () => {
		const parsed = parseCodexDeviceAuthOutput(`To sign in with ChatGPT using device code authorization:
1. Open this link in your browser and sign in to your account
   https://auth.openai.com/codex/device?code=${SECRET}
2. Enter this one-time code
   ABCD-EF12
(expires in 15 minutes)`);
		expect(parsed.userCode).toBe('ABCD-EF12');
		expect(parsed.verificationUrl).toBe('https://auth.openai.com/codex/device');
		expect(parsed.verificationUrl).not.toContain(SECRET);
	});
});

describe('codex CLI auth commands', () => {
	it('pipes an API key to stdin and redacts it from the result', async () => {
		mocks.script.stdout = '';
		mocks.script.stderr = `rejected ${SECRET}`;
		mocks.script.code = 1;
		const result = await runCodexCliLoginApiKey(SECRET);
		expect(result.ok).toBe(false);
		expect(mocks.calls).toHaveLength(1);
		expect(mocks.calls[0]?.args.slice(-2)).toEqual(['login', '--with-api-key']);
		expect(mocks.calls[0]?.args.join(' ')).not.toContain(SECRET);
		expect(mocks.calls[0]?.stdin).toBe(`${SECRET}\n`);
		expect(JSON.stringify({ ok: result.ok, error: result.error, output: result.output })).not.toContain(SECRET);
		expect(result.error).toContain('[redacted]');
	});

	it('does not spawn when the API key is empty', async () => {
		const result = await runCodexCliLoginApiKey('   ');
		expect(result.ok).toBe(false);
		expect(mocks.calls).toHaveLength(0);
	});

	it('parses login status from the CLI and ignores a stale key in auth.json when the CLI says logged out', async () => {
		writeFileSync(
			path.join(home, 'auth.json'),
			JSON.stringify({ auth_mode: 'openai-api-key', OPENAI_API_KEY: SECRET }),
			'utf8'
		);
		mocks.script.stdout = 'Not logged in\n';
		mocks.script.code = 1;
		const status = await getCodexCliLoginStatus();
		expect(status.loggedIn).toBe(false);
		expect(status.authFilePresent).toBe(true);
		expect(JSON.stringify(status)).not.toContain(SECRET);
		expect(mocks.calls[0]?.args.slice(-2)).toEqual(['login', 'status']);
	});

	it('falls back to auth.json mode when the CLI cannot start, without returning the key', async () => {
		writeFileSync(
			path.join(home, 'auth.json'),
			JSON.stringify({ auth_mode: 'chatgpt', tokens: { access_token: SECRET, refresh_token: SECRET } }),
			'utf8'
		);
		const missing = new Error('spawn codex ENOENT') as NodeJS.ErrnoException;
		missing.code = 'ENOENT';
		mocks.script.error = missing;
		const presence = readCodexAuthPresence(home);
		expect(presence).toEqual({ authFilePresent: true, loggedIn: true, method: 'chatgpt' });
		expect(JSON.stringify(presence)).not.toContain(SECRET);
		const status = await getCodexCliLoginStatus();
		expect(status.loggedIn).toBe(true);
		expect(status.method).toBe('chatgpt');
		expect(JSON.stringify(status)).not.toContain(SECRET);
	});

	it('cancels an in-flight browser login', async () => {
		mocks.script.hang = true;
		const pending = runCodexCliLoginBrowser();
		expect(mocks.calls).toHaveLength(1);
		expect(mocks.calls[0]?.args.at(-1)).toBe('login');
		expect(mocks.calls[0]?.args).not.toContain('--with-api-key');
		expect(cancelCodexCliLogin()).toBe(true);
		const result = await pending;
		expect(result.ok).toBe(false);
		expect(result.error).toMatch(/cancelled/i);
	});

	it('logs out with codex logout', async () => {
		mocks.script.stdout = 'Successfully logged out\n';
		mocks.script.code = 0;
		const result = await runCodexCliLogout();
		expect(result.ok).toBe(true);
		expect(mocks.calls.at(-1)?.args.at(-1)).toBe('logout');
	});
});
