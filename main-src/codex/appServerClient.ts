import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface, type Interface } from 'node:readline';
import { EventEmitter } from 'node:events';

import {
	isJsonRpcNotification,
	isJsonRpcResponse,
	type JsonRpcId,
	type JsonRpcMessage,
	type JsonRpcNotification,
} from './appServerProtocol.js';

export type CodexAppServerClientOptions = {
	/** Absolute path to the `codex` binary, or `'codex'` / `'npx'` argv[0]. */
	command: string;
	args?: string[];
	cwd?: string;
	env?: NodeJS.ProcessEnv;
	/** Kill the child if initialize does not complete within this window. */
	initializeTimeoutMs?: number;
};

type Pending = {
	resolve: (value: unknown) => void;
	reject: (err: Error) => void;
};

/**
 * Low-level JSONL client for `codex app-server` over stdio.
 * Does not own product auth. The app-server process reads Codex CLI credentials.
 */
export class CodexAppServerClient extends EventEmitter {
	private proc: ChildProcessWithoutNullStreams | null = null;
	private rl: Interface | null = null;
	private nextId = 1;
	private readonly pending = new Map<JsonRpcId, Pending>();
	private initialized = false;
	private closed = false;

	constructor(private readonly options: CodexAppServerClientOptions) {
		super();
	}

	get isRunning(): boolean {
		return !!this.proc && !this.closed;
	}

	get isInitialized(): boolean {
		return this.initialized;
	}

	async start(): Promise<void> {
		if (this.proc) {
			return;
		}
		const args = this.options.args ?? ['app-server'];
		const proc = spawn(this.options.command, args, {
			cwd: this.options.cwd,
			env: this.options.env ?? process.env,
			stdio: ['pipe', 'pipe', 'pipe'],
			windowsHide: true,
		});
		this.proc = proc;
		this.closed = false;

		proc.on('error', (err) => {
			this.emit('error', err);
			this.failAllPending(err instanceof Error ? err : new Error(String(err)));
		});
		proc.on('exit', (code, signal) => {
			this.emit('exit', { code, signal });
			this.cleanupProcess();
			this.failAllPending(new Error(`codex app-server exited (code=${code}, signal=${signal})`));
		});
		proc.stderr?.on('data', (chunk: Buffer | string) => {
			this.emit('stderr', String(chunk));
		});

		this.rl = createInterface({ input: proc.stdout });
		this.rl.on('line', (line) => this.onLine(line));
	}

	async initialize(params: Record<string, unknown> = {}): Promise<unknown> {
		await this.start();
		const result = await this.request('initialize', {
			clientInfo: {
				name: 'async',
				version: '0.0.0',
			},
			capabilities: {
				experimentalApi: false,
			},
			...params,
		});
		this.notify('initialized', {});
		this.initialized = true;
		return result;
	}

	notify(method: string, params?: unknown): void {
		this.write({ method, params });
	}

	request(method: string, params?: unknown, timeoutMs = 60_000): Promise<unknown> {
		if (!this.proc?.stdin) {
			return Promise.reject(new Error('codex app-server is not running'));
		}
		const id = this.nextId++;
		const payload = { id, method, params };
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`codex app-server request timed out: ${method}`));
			}, timeoutMs);
			this.pending.set(id, {
				resolve: (value) => {
					clearTimeout(timer);
					resolve(value);
				},
				reject: (err) => {
					clearTimeout(timer);
					reject(err);
				},
			});
			try {
				this.write(payload);
			} catch (err) {
				clearTimeout(timer);
				this.pending.delete(id);
				reject(err instanceof Error ? err : new Error(String(err)));
			}
		});
	}

	/** Respond to a server→client request (approvals, etc.). */
	respond(id: JsonRpcId, result: unknown): void {
		this.write({ id, result });
	}

	respondError(id: JsonRpcId, error: { code: number; message: string; data?: unknown }): void {
		this.write({ id, error });
	}

	async stop(): Promise<void> {
		this.closed = true;
		this.initialized = false;
		this.failAllPending(new Error('codex app-server stopped'));
		const proc = this.proc;
		this.cleanupProcess();
		if (!proc) {
			return;
		}
		await new Promise<void>((resolve) => {
			const done = () => resolve();
			proc.once('exit', done);
			try {
				proc.kill('SIGTERM');
			} catch {
				done();
				return;
			}
			setTimeout(() => {
				try {
					proc.kill('SIGKILL');
				} catch {
					/* ignore */
				}
				done();
			}, 2_000).unref?.();
		});
	}

	private write(message: JsonRpcMessage | Record<string, unknown>): void {
		const stdin = this.proc?.stdin;
		if (!stdin || stdin.destroyed) {
			throw new Error('codex app-server stdin is not writable');
		}
		stdin.write(`${JSON.stringify(message)}\n`);
	}

	private onLine(line: string): void {
		const trimmed = line.trim();
		if (!trimmed) {
			return;
		}
		let msg: unknown;
		try {
			msg = JSON.parse(trimmed) as unknown;
		} catch (err) {
			this.emit('parseError', { line: trimmed, error: err });
			return;
		}

		if (isJsonRpcResponse(msg)) {
			const pending = this.pending.get(msg.id);
			if (!pending) {
				this.emit('orphanedResponse', msg);
				return;
			}
			this.pending.delete(msg.id);
			if ('error' in msg && msg.error) {
				pending.reject(new Error(`[${msg.error.code}] ${msg.error.message}`));
			} else {
				pending.resolve((msg as { result: unknown }).result);
			}
			return;
		}

		if (isJsonRpcNotification(msg)) {
			this.emit('notification', msg as JsonRpcNotification);
			this.emit(`notify:${msg.method}`, msg.params);
			return;
		}

		// Server→client request (approvals): has id + method
		if (
			msg &&
			typeof msg === 'object' &&
			'id' in msg &&
			'method' in msg &&
			typeof (msg as { method: unknown }).method === 'string'
		) {
			const req = msg as { id: JsonRpcId; method: string; params?: unknown };
			this.emit('serverRequest', req);
			this.emit(`request:${req.method}`, req);
			return;
		}

		this.emit('unknownMessage', msg);
	}

	private failAllPending(err: Error): void {
		for (const [, p] of this.pending) {
			p.reject(err);
		}
		this.pending.clear();
	}

	private cleanupProcess(): void {
		try {
			this.rl?.close();
		} catch {
			/* ignore */
		}
		this.rl = null;
		this.proc = null;
		this.initialized = false;
	}
}

/** Parse a single JSONL frame — exported for unit tests. */
export function parseAppServerLine(line: string): unknown {
	return JSON.parse(line.trim()) as unknown;
}
