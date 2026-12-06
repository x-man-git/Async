/**
 * Launch Electron with windowsHide so Windows does not pop an extra console
 * when `npm run dev` runs under concurrently (avoids nested npm.cmd windows).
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

const isMain =
	typeof process.argv[1] === 'string' &&
	pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMain) {
	const electronArgs = resolveElectronArgs(process.argv);
	const child = spawn(electron, electronArgs, {
		stdio: 'inherit',
		windowsHide: true,
		env: process.env,
	});

	child.on('exit', (code, signal) => {
		if (signal) {
			process.kill(process.pid, signal);
			return;
		}
		process.exit(code ?? 0);
	});
}
