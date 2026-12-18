/**
 * OpenAI-compatible model capabilities cache (context window hints from `GET /v1/models`).
 *
 * - {@link MODEL_CONTEXT_WINDOW_DEFAULT} — UI/default fallback when a model entry has no window set
 * - {@link refreshOpenAiCompatibleModelCapabilitiesCache} / {@link scheduleRefreshOpenAiModelCapabilitiesIfStale}
 *   persist `context_window` → `max_input_tokens` under userData (aligned with CC modelCapabilities)
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app } from 'electron';
import OpenAI from 'openai';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { getSettings } from '../settingsStore.js';
import { applyOpenAIProviderIdentity } from './providerIdentity.js';
import type { ProviderIdentitySettings } from '../../src/providerIdentitySettings.js';

/** Default context window when the model entry does not set one (matches UI `DEFAULT_CONTEXT_WINDOW_TOKENS_UI`). */
export const MODEL_CONTEXT_WINDOW_DEFAULT = 200_000;

export type ModelCapabilityRecord = {
	id: string;
	max_input_tokens?: number;
};

type CapabilitiesCacheFile = {
	models: ModelCapabilityRecord[];
	timestamp: number;
};

const CAPABILITIES_STALE_MS = 7 * 24 * 60 * 60 * 1000;

function capabilitiesCachePath(): string | null {
	try {
		return join(app.getPath('userData'), '.async', 'cache', 'model-capabilities.json');
	} catch {
		return null;
	}
}

function sortCapabilitiesForMatching(models: ModelCapabilityRecord[]): ModelCapabilityRecord[] {
	return [...models].sort(
		(a, b) => b.id.length - a.id.length || a.id.localeCompare(b.id)
	);
}

/**
 * Sync read of the local capabilities cache; exact id match, then substring match.
 */
export function getModelCapabilityFromCache(model: string): ModelCapabilityRecord | undefined {
	const path = capabilitiesCachePath();
	if (!path) {
		return undefined;
	}
	let parsed: CapabilitiesCacheFile;
	try {
		const raw = readFileSync(path, 'utf8');
		parsed = JSON.parse(raw) as CapabilitiesCacheFile;
	} catch {
		return undefined;
	}
	const list = parsed?.models;
	if (!Array.isArray(list) || list.length === 0) {
		return undefined;
	}
	const m = model.toLowerCase();
	const sorted = sortCapabilitiesForMatching(list);
	const exact = sorted.find((c) => c.id.toLowerCase() === m);
	if (exact) {
		return exact;
	}
	return sorted.find((c) => m.includes(c.id.toLowerCase()));
}

const refreshInFlightByKey = new Map<string, Promise<void>>();
const lastRefreshStartByKey = new Map<string, number>();
const REFRESH_COOLDOWN_MS = 60 * 60 * 1000;

function refreshKey(baseURL: string, apiKey: string): string {
	return `${baseURL.replace(/\/$/, '')}|${apiKey.slice(0, 8)}`;
}

/**
 * Fetch OpenAI-compatible `GET /v1/models`, map `context_window` → `max_input_tokens`,
 * and persist under userData.
 */
export async function refreshOpenAiCompatibleModelCapabilitiesCache(params: {
	baseURL?: string;
	apiKey: string;
	proxyUrl?: string;
	providerIdentity?: ProviderIdentitySettings;
}): Promise<void> {
	const key = params.apiKey.trim() ? refreshKey(params.baseURL ?? 'https://api.openai.com/v1', params.apiKey) : '';
	if (!key) {
		return;
	}
	const existing = refreshInFlightByKey.get(key);
	if (existing) {
		return existing;
	}
	const p = (async () => {
		let httpAgent: InstanceType<typeof HttpsProxyAgent> | undefined;
		const proxyRaw = params.proxyUrl?.trim();
		if (proxyRaw) {
			try {
				httpAgent = new HttpsProxyAgent(proxyRaw);
			} catch {
				return;
			}
		}
		const client = new OpenAI(
			applyOpenAIProviderIdentity(getSettings(), {
				apiKey: params.apiKey,
				baseURL: params.baseURL?.trim() || undefined,
				httpAgent,
				maxRetries: 0,
				timeout: 45_000,
			}, params.providerIdentity)
		);
		const page = await client.models.list();
		const models: ModelCapabilityRecord[] = [];
		for (const row of page.data) {
			const ext = row as unknown as Record<string, unknown>;
			const cw = ext.context_window;
			if (typeof cw === 'number' && cw >= 4096) {
				models.push({ id: row.id, max_input_tokens: cw });
			}
		}
		if (models.length === 0) {
			return;
		}
		const path = capabilitiesCachePath();
		if (!path) {
			return;
		}
		const payload: CapabilitiesCacheFile = {
			models: sortCapabilitiesForMatching(models),
			timestamp: Date.now(),
		};
		try {
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
		} catch {
			/* ignore */
		}
	})().finally(() => {
		refreshInFlightByKey.delete(key);
	});
	refreshInFlightByKey.set(key, p);
	return p;
}

/** At most one background refresh per cooldown window; used on the chat path without blocking. */
export function scheduleRefreshOpenAiModelCapabilitiesIfStale(params: {
	baseURL?: string;
	apiKey: string;
	proxyUrl?: string;
	providerIdentity?: ProviderIdentitySettings;
}): void {
	const path = capabilitiesCachePath();
	let stale = true;
	try {
		if (path) {
			const raw = readFileSync(path, 'utf8');
			const parsed = JSON.parse(raw) as CapabilitiesCacheFile;
			if (parsed?.timestamp && Date.now() - parsed.timestamp < CAPABILITIES_STALE_MS) {
				stale = false;
			}
		}
	} catch {
		stale = true;
	}
	if (!stale) {
		return;
	}
	const key = refreshKey(params.baseURL?.trim() || 'https://api.openai.com/v1', params.apiKey);
	const now = Date.now();
	if (now - (lastRefreshStartByKey.get(key) ?? 0) < REFRESH_COOLDOWN_MS) {
		return;
	}
	lastRefreshStartByKey.set(key, now);
	void refreshOpenAiCompatibleModelCapabilitiesCache(params).catch(() => {});
}
