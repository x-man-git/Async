import { afterEach, describe, expect, it } from 'vitest';
import {
	AGENT_SIDEBAR_PIN_STORAGE_KEY,
	readAgentSidebarPinState,
	writeAgentSidebarPinState,
} from './agentSidebarPinStorage';

describe('agentSidebarPinStorage', () => {
	const store = new Map<string, string>();
	const fake = {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => {
			store.set(k, v);
		},
		removeItem: (k: string) => {
			store.delete(k);
		},
	};

	afterEach(() => {
		store.clear();
		delete (globalThis as { localStorage?: unknown }).localStorage;
		delete (globalThis as { window?: unknown }).window;
	});

	function installStorage() {
		(globalThis as { localStorage?: typeof fake }).localStorage = fake;
		(globalThis as { window?: { localStorage: typeof fake } }).window = { localStorage: fake };
	}

	it('round-trips pinnedOrder / recentOrder', () => {
		installStorage();
		writeAgentSidebarPinState({
			pinnedOrder: ['a', 'b'],
			recentOrder: ['c'],
		});
		expect(readAgentSidebarPinState()).toEqual({
			pinnedOrder: ['a', 'b'],
			recentOrder: ['c'],
		});
	});

	it('falls back on corrupt JSON', () => {
		installStorage();
		window.localStorage.setItem(AGENT_SIDEBAR_PIN_STORAGE_KEY, '{not-json');
		expect(readAgentSidebarPinState()).toEqual({ pinnedOrder: [], recentOrder: [] });
	});
});
