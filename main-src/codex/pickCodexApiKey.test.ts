import { describe, expect, it } from 'vitest';
import { pickCodexApiKey } from './appServerHost.js';

describe('pickCodexApiKey', () => {
	it('prefers an explicit key, then Codex BYOK, then OpenAI settings, then the environment', () => {
		const settings = {
			codex: { apiKey: 'codex-key' },
			openAI: { apiKey: 'openai-key' },
		};
		expect(pickCodexApiKey(' explicit ', settings, 'env-key')).toBe('explicit');
		expect(pickCodexApiKey('  ', settings, 'env-key')).toBe('codex-key');
		expect(pickCodexApiKey(null, { openAI: { apiKey: 'openai-key' } }, 'env-key')).toBe('openai-key');
		expect(pickCodexApiKey(null, {}, 'env-key')).toBe('env-key');
		expect(pickCodexApiKey(null, {}, '  ')).toBeNull();
	});
});
