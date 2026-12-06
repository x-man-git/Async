import { describe, expect, it } from 'vitest';

import { resolveElectronArgs } from './start-electron.mjs';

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
