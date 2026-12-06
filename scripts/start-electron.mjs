/**
 * Launch Electron directly (not via nested `npm.cmd`) so Windows does not pop
 * extra console windows under concurrently.
 *
 * Do NOT pass windowsHide on this spawn: on Windows that flag hides the
 * Electron BrowserWindow itself (IsWindowVisible=false) even after main-process
 * `win.show()` / ready-to-show. Console suppression comes from avoiding nested
 * npm.cmd, not from hiding the Electron process.
 *
 * Contract: with no CLI args this must behave like `electron .` (app root).
 * Extra argv (devtools flags, paths) are forwarded unchanged.
 */
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import electron from 'electron';

/**
 * @param {string[]} argv process.argv-shaped list
 * @returns {string[]} args to pass to the Electron binary
 */
export function resolveElectronArgs(argv) {
	const forwarded = argv.slice(2).filter((arg) => arg.length > 0);
	// Default to app root — `node scripts/start-electron.mjs` must equal `electron .`
	return forwarded.length > 0 ? forwarded : ['.'];
}

/**
 * Spawn options for the Electron child. Exported for regression tests.
 * @returns {import('node:child_process').SpawnOptions}
 */
export function resolveElectronSpawnOptions() {
	return {
		stdio: 'inherit',
		env: process.env,
		// windowsHide intentionally omitted — see file header.
	};
}

const isMain =
	typeof process.argv[1] === 'string' &&
	pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMain) {
	const electronArgs = resolveElectronArgs(process.argv);
	const child = spawn(electron, electronArgs, resolveElectronSpawnOptions());

	child.on('exit', (code, signal) => {
		if (signal) {
			process.kill(process.pid, signal);
			return;
		}
		process.exit(code ?? 0);
	});
}
