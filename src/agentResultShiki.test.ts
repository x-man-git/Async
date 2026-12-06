import { describe, expect, it } from 'vitest';
import { colorizeJoinedLines, languageIdFromPath } from './agentResultShiki';

describe('agentResultShiki', () => {
	it('maps source paths to shiki languages', () => {
		expect(languageIdFromPath('src/app.ts')).toBe('typescript');
		expect(languageIdFromPath('script.sh')).toBe('bash');
		expect(languageIdFromPath('README')).toBe('plaintext');
	});

	it('returns per-line inline html', async () => {
		const html = await colorizeJoinedLines(['const n = 1;'], 'typescript');
		expect(html).not.toBeNull();
		expect(html?.[0]).toContain('const');
		expect(html?.[0]).toContain('style="color:');
	});
});
