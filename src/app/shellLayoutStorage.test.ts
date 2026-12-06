import { describe, expect, it } from 'vitest';
import { clampSidebarLayout, readStoredShellLayoutModeFromKey } from './shellLayoutStorage';

describe('shellLayoutStorage', () => {
	it('clampSidebarLayout keeps rails within min/max for a typical viewport', () => {
		const { left, right } = clampSidebarLayout(100, 100);
		expect(left).toBeGreaterThanOrEqual(200);
		expect(right).toBeGreaterThanOrEqual(260);
	});

	it('readStoredShellLayoutModeFromKey falls back to agent for missing key', () => {
		expect(readStoredShellLayoutModeFromKey('__void-shell-nonexistent-layout-key__')).toBe('agent');
	});

	it('readStoredShellLayoutModeFromKey coerces legacy editor to agent', () => {
		const key = '__async-shell-layout-coerce-editor__';
		const store = new Map<string, string>([[key, 'editor']]);
		const fake = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => {
				store.set(k, v);
			},
			removeItem: (k: string) => {
				store.delete(k);
			},
		};
		(globalThis as { localStorage?: typeof fake }).localStorage = fake;
		(globalThis as { window?: { localStorage: typeof fake } }).window = { localStorage: fake };
		try {
			expect(readStoredShellLayoutModeFromKey(key)).toBe('agent');
		} finally {
			delete (globalThis as { localStorage?: unknown }).localStorage;
			delete (globalThis as { window?: unknown }).window;
		}
	});
});
