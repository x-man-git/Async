import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { resolveElectronArgs, resolveElectronSpawnOptions } from './start-electron.mjs';

describe('resolveElectronArgs', () => {
	it('defaults to app root when start-electron.mjs is invoked with no args', () => {
		expect(resolveElectronArgs(['node', 'scripts/start-electron.mjs'])).toEqual(['.']);
	});

	it('forwards extra argv for devtools and custom entry paths', () => {
		expect(
			resolveElectronArgs(['node', 'scripts/start-electron.mjs', '.', '--inspect=9229'])
		).toEqual(['.', '--inspect=9229']);
		expect(resolveElectronArgs(['node', 'scripts/start-electron.mjs', 'dist'])).toEqual([
			'dist',
		]);
	});
});

describe('resolveElectronSpawnOptions', () => {
	it('does not set windowsHide (hides BrowserWindow on Windows)', () => {
		const opts = resolveElectronSpawnOptions();
		expect(opts.windowsHide).toBeUndefined();
		expect('windowsHide' in opts).toBe(false);
		expect(opts.stdio).toBe('inherit');
	});

	it('keeps windowsHide out of the start-electron spawn call', () => {
		const srcPath = fileURLToPath(new URL('./start-electron.mjs', import.meta.url));
		const src = readFileSync(srcPath, 'utf8');
		// Allow mentioning the flag in comments; forbid enabling it in options.
		expect(src).not.toMatch(/windowsHide\s*:\s*true/);
		expect(src).toContain('windowsHide intentionally omitted');
		expect(src).toContain('resolveElectronSpawnOptions');
	});
});

