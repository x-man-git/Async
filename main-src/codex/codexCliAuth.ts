import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { mergeCodexSpawnEnv, resolveCodexBinary, type ResolvedCodexBinary } from './resolveCodexBinary.js';

/**
 * Codex CLI auth (`codex login` / `codex logout`).
 * Credentials stay in the CLI store (`~/.codex/auth.json` or the OS keyring).
 * Async must not copy API keys into settings.json or logs.
 */

export type CodexCliAuthCommand = 'status' | 'browser' | 'device' | 'apiKey' | 'logout';

export type CodexCliAuthMethod = 'chatgpt' | 'api' | 'unknown';

export type CodexCliLoginStatus = {
	loggedIn: boolean;
	method: CodexCliAuthMethod | null;
	/** Safe one-line summary. Never includes tokens or API keys. */
	summary: string;
	authFilePresent: boolean;
	error?: string;
};

export type CodexCliCommandResult = {
	ok: boolean;
	code: number | null;
	/** Redacted CLI output, safe to show in the UI. */
	output: string;
	error?: string;
	userCode?: string;
	verificationUrl?: string;
};

export type CodexCliLoginRunOptions = {
	onOutput?: (update: { output: string; userCode?: string; verificationUrl?: string }) => void;
};

const STATUS_TIMEOUT_MS = 20_000;
const LOGOUT_TIMEOUT_MS = 30_000;
const API_KEY_TIMEOUT_MS = 60_000;
const INTERACTIVE_LOGIN_TIMEOUT_MS = 10 * 60_000;
const OUTPUT_LIMIT = 32_000;

const SECRET_PATTERNS = [
	/sk-(?:proj-)?[A-Za-z0-9*_\-]{8,}/g,
	/eyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}/g,
];

type ActiveLogin = {
	child: ChildProcessWithoutNullStreams;
	cancelled: boolean;
};

let activeLogin: ActiveLogin | null = null;

export function codexCliAuthArgs(command: CodexCliAuthCommand): string[] {
	switch (command) {
		case 'status':
			return ['login', 'status'];
		case 'browser':
			return ['login'];
		case 'device':
			return ['login', '--device-auth'];
		case 'apiKey':
			return ['login', '--with-api-key'];
		case 'logout':
			return ['logout'];
		default:
			return ['login', 'status'];
	}
}

export function buildCodexCliAuthInvocation(
	command: CodexCliAuthCommand
): { command: string; args: string[]; env?: ResolvedCodexBinary['env'] } {
	const resolved = resolveCodexBinary();
	return {
		command: resolved.command,
		args: [...resolved.argsPrefix, ...codexCliAuthArgs(command)],
		...(resolved.env ? { env: resolved.env } : {}),
	};
}

export function redactCodexSecrets(text: string, extraSecrets: string[] = []): string {
	let out = text;
	for (const secret of extraSecrets) {
		const trimmed = secret.trim();
		if (trimmed.length >= 6) {
			out = out.split(trimmed).join('[redacted]');
		}
	}
	for (const pattern of SECRET_PATTERNS) {
		out = out.replace(pattern, '[redacted]');
	}
	return out;
}

export function codexHomeDir(): string {
	const fromEnv = process.env.CODEX_HOME?.trim();
	if (fromEnv) {
		return fromEnv;
	}
	return path.join(os.homedir(), '.codex');
}

/**
 * Detect whether the Codex CLI credential file exists and which mode it uses.
 * Does not return file contents, tokens, or API keys.
 */
export function readCodexAuthPresence(home = codexHomeDir()): {
	authFilePresent: boolean;
	loggedIn: boolean;
	method: CodexCliAuthMethod | null;
} {
	const authPath = path.join(home, 'auth.json');
	if (!existsSync(authPath)) {
		return { authFilePresent: false, loggedIn: false, method: null };
	}
	try {
		const parsed = JSON.parse(readFileSync(authPath, 'utf8')) as unknown;
		const classified = classifyAuthDocument(parsed);
		return { authFilePresent: true, loggedIn: classified.loggedIn, method: classified.method };
	} catch {
		return { authFilePresent: true, loggedIn: false, method: null };
	}
}

export function parseCodexLoginStatus(stdout: string): {
	loggedIn: boolean;
	method: CodexCliAuthMethod | null;
	summary: string;
	definitive: boolean;
} {
	const trimmed = stdout.trim();
	if (!trimmed) {
		return { loggedIn: false, method: null, summary: '', definitive: false };
	}
	const fromJson = parseStatusJson(trimmed);
	if (fromJson) {
		return fromJson;
	}
	const text = trimmed.toLowerCase();
	if (/\bnot\s+logged\s+in\b|\blogged\s+out\b|\bunauthenticated\b/.test(text) && !/logged in using/.test(text)) {
		return { loggedIn: false, method: null, summary: 'Not logged in', definitive: true };
	}
	if (/logged\s+in|successfully signed in|authenticated/.test(text)) {
		const method = methodFromStatusText(text);
		return {
			loggedIn: true,
			method,
			summary: summaryForMethod(method),
			definitive: true,
		};
	}
	return { loggedIn: false, method: null, summary: '', definitive: false };
}

export function parseCodexDeviceAuthOutput(text: string): { userCode?: string; verificationUrl?: string } {
	const urlMatch = text.match(/https?:\/\/[^\s<>"')]+/i);
	const verificationUrl = urlMatch ? safeAuthUrl(urlMatch[0]) : undefined;
	const labeled = text.match(/one-time code[\s\S]{0,400}?\b([A-Za-z0-9]{4,}(?:-[A-Za-z0-9]{4,}){0,3})\b/i);
	const dashed = text.match(/\b([A-Z0-9]{4,}(?:-[A-Z0-9]{4,}){1,3})\b/);
	const userCode = labeled?.[1] ?? dashed?.[1];
	return {
		...(userCode ? { userCode } : {}),
		...(verificationUrl ? { verificationUrl } : {}),
	};
}

export function cancelCodexCliLogin(): boolean {
	const current = activeLogin;
	if (!current || current.cancelled) {
		return false;
	}
	current.cancelled = true;
	try {
		current.child.kill();
	} catch {
		/* already exited */
	}
	return true;
}

export async function getCodexCliLoginStatus(): Promise<CodexCliLoginStatus> {
	const presence = readCodexAuthPresence();
	const ran = await runCommand('status', { timeoutMs: STATUS_TIMEOUT_MS });
	const parsed = parseCodexLoginStatus(ran.output);
	if (parsed.definitive) {
		const method = parsed.loggedIn ? (parsed.method ?? presence.method ?? 'unknown') : null;
		return {
			loggedIn: parsed.loggedIn,
			method,
			summary: parsed.summary || (parsed.loggedIn ? summaryForMethod(method) : 'Not logged in'),
			authFilePresent: presence.authFilePresent,
		};
	}
	if (presence.loggedIn) {
		return {
			loggedIn: true,
			method: presence.method ?? 'unknown',
			summary: summaryForMethod(presence.method ?? 'unknown'),
			authFilePresent: true,
			...(ran.error ? { error: ran.error } : {}),
		};
	}
	return {
		loggedIn: false,
		method: null,
		summary: 'Not logged in',
		authFilePresent: presence.authFilePresent,
		...(ran.error ? { error: ran.error } : {}),
	};
}

export function runCodexCliLoginBrowser(options?: CodexCliLoginRunOptions): Promise<CodexCliCommandResult> {
	return runLoginCommand('browser', { timeoutMs: INTERACTIVE_LOGIN_TIMEOUT_MS, onOutput: options?.onOutput });
}

export function runCodexCliLoginDeviceAuth(options?: CodexCliLoginRunOptions): Promise<CodexCliCommandResult> {
	return runLoginCommand('device', { timeoutMs: INTERACTIVE_LOGIN_TIMEOUT_MS, onOutput: options?.onOutput });
}

export function runCodexCliLoginApiKey(apiKey: string): Promise<CodexCliCommandResult> {
	const key = apiKey.trim();
	if (!key || /[\r\n\0]/.test(key)) {
		return Promise.resolve({
			ok: false,
			code: null,
			output: '',
			error: 'Enter an API key to sign in with the Codex CLI.',
		});
	}
	return runLoginCommand('apiKey', {
		timeoutMs: API_KEY_TIMEOUT_MS,
		stdinText: `${key}\n`,
		secrets: [key],
	});
}

export async function runCodexCliLogout(): Promise<CodexCliCommandResult> {
	cancelCodexCliLogin();
	return runCommand('logout', { timeoutMs: LOGOUT_TIMEOUT_MS });
}

function runLoginCommand(
	command: 'browser' | 'device' | 'apiKey',
	options: { timeoutMs: number; stdinText?: string; secrets?: string[]; onOutput?: CodexCliLoginRunOptions['onOutput'] }
): Promise<CodexCliCommandResult> {
	if (activeLogin && !activeLogin.cancelled) {
		return Promise.resolve({
			ok: false,
			code: null,
			output: '',
			error: 'A Codex CLI sign-in is already in progress.',
		});
	}
	return runCommand(command, options);
}

function runCommand(
	command: CodexCliAuthCommand,
	options: {
		timeoutMs: number;
		stdinText?: string;
		secrets?: string[];
		onOutput?: CodexCliLoginRunOptions['onOutput'];
	}
): Promise<CodexCliCommandResult> {
	const invocation = buildCodexCliAuthInvocation(command);
	const secrets = options.secrets ?? [];
	const trackLogin = command === 'browser' || command === 'device' || command === 'apiKey';
	return new Promise((resolve) => {
		let child: ChildProcessWithoutNullStreams;
		try {
			child = spawn(invocation.command, invocation.args, {
				env: mergeCodexSpawnEnv(process.env, invocation.env),
				stdio: ['pipe', 'pipe', 'pipe'],
				windowsHide: true,
			});
		} catch (err) {
			resolve(failedResult(err, secrets));
			return;
		}

		let settled = false;
		let timedOut = false;
		let stdout = '';
		let stderr = '';
		const session: ActiveLogin = { child, cancelled: false };
		if (trackLogin) {
			activeLogin = session;
		}

		const publish = () => {
			if (!options.onOutput) {
				return;
			}
			const combined = `${stdout}\n${stderr}`;
			const parsed = parseCodexDeviceAuthOutput(combined);
			options.onOutput({
				output: redactCodexSecrets(combined, secrets).slice(-4_000),
				...parsed,
			});
		};

		const finish = (result: CodexCliCommandResult) => {
			if (settled) {
				return;
			}
			settled = true;
			clearTimeout(timer);
			if (activeLogin?.child === child) {
				activeLogin = null;
			}
			resolve(result);
		};

		const timer = setTimeout(() => {
			timedOut = true;
			try {
				child.kill();
			} catch {
				/* already exited */
			}
		}, options.timeoutMs);

		child.stdout?.on('data', (chunk: Buffer | string) => {
			stdout = appendOutput(stdout, chunk);
			publish();
		});
		child.stderr?.on('data', (chunk: Buffer | string) => {
			stderr = appendOutput(stderr, chunk);
			publish();
		});
		child.stdin?.on('error', () => {
			/* spawn ENOENT can error the stdin pipe; the exit/error handler reports it */
		});
		child.on('error', (err: Error) => {
			finish(failedResult(err, secrets));
		});
		child.on('exit', (code, signal) => {
			const parsed = parseCodexDeviceAuthOutput(`${stdout}\n${stderr}`);
			const output = redactCodexSecrets(`${stdout}${stderr ? `\n${stderr}` : ''}`, secrets).trim().slice(0, 4_000);
			if (session.cancelled) {
				finish({
					ok: false,
					code: typeof code === 'number' ? code : null,
					output,
					error: 'Codex CLI sign-in was cancelled.',
					...parsed,
				});
				return;
			}
			if (timedOut) {
				finish({
					ok: false,
					code: typeof code === 'number' ? code : null,
					output,
					error: 'Codex CLI timed out.',
					...parsed,
				});
				return;
			}
			const ok = code === 0;
			const statusParsed = command === 'status' ? parseCodexLoginStatus(stdout) : null;
			const statusOk = !!statusParsed?.definitive;
			finish({
				ok: ok || statusOk,
				code: typeof code === 'number' ? code : null,
				output: statusParsed?.definitive ? statusParsed.summary : output,
				...(!ok && !statusOk
					? {
							error: output
								? `Codex CLI exited with code ${code ?? signal ?? 'unknown'}: ${output.slice(0, 500)}`
								: `Codex CLI exited with code ${code ?? signal ?? 'unknown'}.`,
						}
					: {}),
				...parsed,
			});
		});

		try {
			if (options.stdinText !== undefined) {
				child.stdin.write(options.stdinText);
			}
			child.stdin.end();
		} catch (err) {
			finish(failedResult(err, secrets));
			try {
				child.kill();
			} catch {
				/* ignore */
			}
		}
	});
}

function failedResult(err: unknown, secrets: string[]): CodexCliCommandResult {
	return {
		ok: false,
		code: null,
		output: '',
		error: cliFailureMessage(err, secrets),
	};
}

function cliFailureMessage(err: unknown, secrets: string[]): string {
	const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
	if (code === 'ENOENT') {
		return 'Codex CLI was not found. Install the Codex CLI so `codex` is on PATH, or set ASYNC_CODEX_BIN.';
	}
	const message = err instanceof Error ? err.message : String(err ?? 'Codex CLI failed');
	return redactCodexSecrets(message, secrets).slice(0, 500);
}

function appendOutput(current: string, chunk: Buffer | string): string {
	const next = current + String(chunk);
	return next.length > OUTPUT_LIMIT ? next.slice(-OUTPUT_LIMIT) : next;
}

function summaryForMethod(method: CodexCliAuthMethod | null): string {
	if (method === 'chatgpt') {
		return 'Logged in using ChatGPT';
	}
	if (method === 'api') {
		return 'Logged in using an API key';
	}
	return 'Logged in';
}

function methodFromStatusText(text: string): CodexCliAuthMethod {
	if (/chatgpt/.test(text)) {
		return 'chatgpt';
	}
	if (/bedrock|workload identity|access token/.test(text)) {
		return 'unknown';
	}
	if (/api[\s_-]?key/.test(text)) {
		return 'api';
	}
	return 'unknown';
}

function methodFromMode(mode: string | null): CodexCliAuthMethod | null {
	if (!mode) {
		return null;
	}
	const normalized = mode.toLowerCase().replace(/[\s_-]/g, '');
	if (!normalized) {
		return null;
	}
	if (normalized.includes('chatgpt') || normalized === 'chat') {
		return 'chatgpt';
	}
	if (normalized.includes('bedrock') || normalized.includes('workload') || normalized.includes('accesstoken')) {
		return 'unknown';
	}
	if (normalized.includes('apikey') || normalized.includes('openaiapi') || normalized === 'api') {
		return 'api';
	}
	return 'unknown';
}

function classifyAuthDocument(value: unknown): { loggedIn: boolean; method: CodexCliAuthMethod | null } {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return { loggedIn: false, method: null };
	}
	const rec = value as Record<string, unknown>;
	const mode =
		typeof rec.auth_mode === 'string'
			? rec.auth_mode
			: typeof rec.authMode === 'string'
				? rec.authMode
				: typeof rec.type === 'string'
					? rec.type
					: null;
	const method = methodFromMode(mode);
	const apiKey = rec.OPENAI_API_KEY;
	const hasApiKey = typeof apiKey === 'string' && apiKey.trim().length > 0;
	const tokens = rec.tokens;
	const hasTokens = !!tokens && typeof tokens === 'object' && !Array.isArray(tokens) && Object.keys(tokens as object).length > 0;
	const hasAccess = typeof rec.access_token === 'string' && rec.access_token.trim().length > 0;
	if (method === 'chatgpt' || hasTokens || hasAccess) {
		return { loggedIn: true, method: method === 'api' ? 'api' : method === 'unknown' ? 'unknown' : 'chatgpt' };
	}
	if (method === 'api' || hasApiKey) {
		return { loggedIn: true, method: 'api' };
	}
	if (method === 'unknown') {
		return { loggedIn: true, method: 'unknown' };
	}
	return { loggedIn: false, method: null };
}

function parseStatusJson(trimmed: string): {
	loggedIn: boolean;
	method: CodexCliAuthMethod | null;
	summary: string;
	definitive: boolean;
} | null {
	const candidate = trimmed.startsWith('{') ? trimmed : firstJsonLine(trimmed);
	if (!candidate) {
		return null;
	}
	try {
		const parsed = JSON.parse(candidate) as Record<string, unknown>;
		if (!parsed || typeof parsed !== 'object') {
			return null;
		}
		const hasFlag = 'loggedIn' in parsed || 'logged_in' in parsed || 'authenticated' in parsed;
		if (!hasFlag && !('authMode' in parsed) && !('auth_mode' in parsed)) {
			return null;
		}
		const loggedIn = parsed.loggedIn === true || parsed.logged_in === true || parsed.authenticated === true;
		const modeRaw = [parsed.authMode, parsed.auth_mode, parsed.mode, parsed.type].find((value) => typeof value === 'string');
		const method = methodFromMode(typeof modeRaw === 'string' ? modeRaw : null);
		const signedIn = loggedIn || method !== null;
		return {
			loggedIn: signedIn,
			method: signedIn ? (method ?? 'unknown') : null,
			summary: signedIn ? summaryForMethod(method ?? 'unknown') : 'Not logged in',
			definitive: true,
		};
	} catch {
		return null;
	}
}

function firstJsonLine(text: string): string | null {
	for (const line of text.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
			return trimmed;
		}
	}
	return null;
}

const SENSITIVE_QUERY_KEYS = ['code', 'token', 'access_token', 'refresh_token', 'id_token', 'api_key', 'apiKey'];

function safeAuthUrl(raw: string): string | undefined {
	try {
		const url = new URL(raw);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') {
			return undefined;
		}
		for (const key of [...url.searchParams.keys()]) {
			if (SENSITIVE_QUERY_KEYS.includes(key.toLowerCase())) {
				url.searchParams.delete(key);
			}
		}
		return url.toString();
	} catch {
		return undefined;
	}
}
