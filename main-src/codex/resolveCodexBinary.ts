import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * Resolve a `codex` CLI binary for spawning `codex app-server`.
 * Prefers the platform binary shipped with `@openai/codex` when installed,
 * then `ASYNC_CODEX_BIN`, then PATH (`codex`).
 */
export function resolveCodexBinary(): { command: string; argsPrefix: string[] } {
	const requireFrom = (filename: string) => {
		try {
			return createRequire(filename);
		} catch {
			return null;
		}
	};

	const candidatesRequire = [
		requireFrom(path.join(process.cwd(), 'package.json')),
		requireFrom(path.join(__dirname, '..', '..', 'package.json')),
		typeof __filename === 'string' ? requireFrom(__filename) : null,
	].filter(Boolean) as Array<NodeRequire>;

	for (const req of candidatesRequire) {
		try {
			const pkgJson = req.resolve('@openai/codex/package.json');
			const root = path.dirname(pkgJson);
			const bins = [
				path.join(root, 'bin', 'codex.js'),
				path.join(root, 'bin', 'codex'),
				path.join(root, 'codex.js'),
			];
			for (const c of bins) {
				if (existsSync(c)) {
					if (c.endsWith('.js')) {
						return { command: process.execPath, argsPrefix: [c] };
					}
					return { command: c, argsPrefix: [] };
				}
			}
		} catch {
			/* try next */
		}
	}

	if (process.env.ASYNC_CODEX_BIN && existsSync(process.env.ASYNC_CODEX_BIN)) {
		return { command: process.env.ASYNC_CODEX_BIN, argsPrefix: [] };
	}

	return { command: 'codex', argsPrefix: [] };
}
