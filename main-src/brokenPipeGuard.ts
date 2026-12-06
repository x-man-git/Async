/**
 * Guard for Windows + piped `npm run dev` / concurrently: when Electron's
 * stdout/stderr is a closed pipe, `console.log` can throw `EPIPE` from a
 * Session (or other) callback and Electron surfaces an "Uncaught Exception"
 * dialog that interrupts the app.
 *
 * Install as early as possible in the main process entry.
 */

export function isBrokenPipeError(err: unknown): boolean {
	if (!err || typeof err !== 'object') {
		return false;
	}
	const code = (err as NodeJS.ErrnoException).code;
	return code === 'EPIPE' || code === 'ERR_STREAM_DESTROYED';
}

type ConsoleMethod = (...args: unknown[]) => void;

function wrapConsoleMethod(original: ConsoleMethod): ConsoleMethod {
	return (...args: unknown[]) => {
		try {
			original(...args);
		} catch (err) {
			if (!isBrokenPipeError(err)) {
				throw err;
			}
		}
	};
}

function attachStdioErrorHandler(stream: NodeJS.WriteStream | null | undefined): void {
	if (!stream || typeof stream.on !== 'function') {
		return;
	}
	stream.on('error', (err: NodeJS.ErrnoException) => {
		if (isBrokenPipeError(err)) {
			return;
		}
		// Unexpected stdio errors: best-effort log without rethrowing (would loop).
		try {
			process.stderr.write(`[main] stdio error: ${err?.message ?? String(err)}\n`);
		} catch {
			/* ignore */
		}
	});
}

let installed = false;

/**
 * Softens console + stdio against broken pipes, and swallows EPIPE
 * uncaughtExceptions so Electron does not show the fatal dialog.
 * Non-EPIPE uncaught exceptions are re-emitted so they remain visible.
 */
export function installBrokenPipeGuards(): void {
	if (installed) {
		return;
	}
	installed = true;

	attachStdioErrorHandler(process.stdout);
	attachStdioErrorHandler(process.stderr);

	for (const key of ['log', 'info', 'warn', 'error', 'debug'] as const) {
		const original = console[key].bind(console) as ConsoleMethod;
		console[key] = wrapConsoleMethod(original) as typeof console.log;
	}

	process.on('uncaughtException', (err) => {
		if (isBrokenPipeError(err)) {
			return;
		}
		// Preserve visibility for real bugs without relying on a broken console.
		try {
			process.stderr.write(
				`[main] uncaughtException: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`
			);
		} catch {
			/* ignore */
		}
	});
}

/** Test helper — reset the singleton so suites can reinstall. */
export function resetBrokenPipeGuardsForTests(): void {
	installed = false;
}
