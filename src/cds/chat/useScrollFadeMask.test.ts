import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

describe('useScrollFadeMask sticky contract', () => {
	it('zeros top fade using .ref-msg-sticky-user-wrap', () => {
		const path = fileURLToPath(new URL('./useScrollFadeMask.ts', import.meta.url));
		const src = readFileSync(path, 'utf8');
		const queryLine = src
			.split('\n')
			.find((line) => line.includes('querySelector'));
		expect(queryLine).toBeTruthy();
		expect(queryLine).toContain('.ref-msg-sticky-user-wrap');
		expect(queryLine).not.toContain('is-sticky-active');
		expect(queryLine).not.toContain('is-sticky-user');
	});
});
