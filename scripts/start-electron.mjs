/**
 * Launch Electron with windowsHide so Windows does not pop an extra console
 * when `npm run dev` runs under concurrently (avoids nested npm.cmd windows).
 */
import { spawn } from 'node:child_process';
import electron from 'electron';

const child = spawn(electron, process.argv.slice(2), {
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
