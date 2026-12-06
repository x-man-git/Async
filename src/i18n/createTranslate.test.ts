import { describe, expect, it } from 'vitest';
import { createTranslate, defaultT, normalizeLocale } from './createTranslate';

describe('normalizeLocale', () => {
	it('keeps explicit English', () => {
		expect(normalizeLocale('en')).toBe('en');
	});

	it('keeps explicit Simplified Chinese', () => {
		expect(normalizeLocale('zh-CN')).toBe('zh-CN');
	});

	it('falls back to English for unknown or missing values', () => {
		expect(normalizeLocale(undefined)).toBe('en');
		expect(normalizeLocale(null)).toBe('en');
		expect(normalizeLocale('')).toBe('en');
		expect(normalizeLocale('fr')).toBe('en');
		expect(normalizeLocale('zh')).toBe('en');
		expect(normalizeLocale(1)).toBe('en');
	});
});

describe('defaultT', () => {
	it('uses English as the no-context fallback', () => {
		expect(defaultT('settings.language')).toBe('Display language');
		expect(defaultT('settings.language')).toBe(createTranslate('en')('settings.language'));
		expect(createTranslate('zh-CN')('settings.language')).not.toBe('Display language');
	});
});
