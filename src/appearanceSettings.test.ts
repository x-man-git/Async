import { describe, expect, it } from 'vitest';
import {
	applyAppearanceSettingsToDom,
	CDS_WINDOW_CHROME,
	defaultAppearanceSettingsForScheme,
	nativeWindowChromeFromAppearance,
	normalizeAppearanceSettings,
} from './appearanceSettings';

function withFakeDocument(test: (style: Map<string, string>, attributes: Map<string, string>) => void): void {
	const previousDocument = globalThis.document;
	const style = new Map<string, string>();
	const fakeStyle = {
		setProperty: (key: string, value: string) => style.set(key, value),
		removeProperty: (key: string) => style.delete(key),
	};
	const attributes = new Map<string, string>();
	globalThis.document = {
		documentElement: {
			style: fakeStyle,
			setAttribute: (key: string, value: string) => attributes.set(key, value),
			removeAttribute: (key: string) => attributes.delete(key),
		},
	} as unknown as Document;
	try {
		test(style, attributes);
	} finally {
		globalThis.document = previousDocument;
	}
}

describe('appearance settings', () => {
	it('ignores saved theme colors and presets', () => {
		const normalized = normalizeAppearanceSettings(
			{
				themePresetId: 'forest',
				accentColor: '#2255AA',
				backgroundColor: '#101820',
				foregroundColor: '#EEF3F8',
				contrast: 90,
				translucentSidebar: true,
				uiFontPreset: 'segoe',
				codeFontPreset: 'jetbrains',
			},
			'dark'
		);
		const defaults = defaultAppearanceSettingsForScheme('dark');
		expect(normalized.themePresetId).toBe('async');
		expect(normalized.accentColor).toBe(defaults.accentColor);
		expect(normalized.backgroundColor).toBe(defaults.backgroundColor);
		expect(normalized.foregroundColor).toBe(defaults.foregroundColor);
		expect(normalized.contrast).toBe(defaults.contrast);
		expect(normalized.translucentSidebar).toBe(false);
		expect(normalized.uiFontPreset).toBe('segoe');
		expect(normalized.codeFontPreset).toBe('jetbrains');
	});

	it('uses CDS surface colors for native chrome in both schemes', () => {
		const custom = normalizeAppearanceSettings(
			{ backgroundColor: '#ABCDEF', accentColor: '#112233' },
			'dark'
		);
		expect(nativeWindowChromeFromAppearance(custom, 'dark', { settingsPageOpen: true })).toEqual(
			CDS_WINDOW_CHROME.dark
		);
		expect(nativeWindowChromeFromAppearance(custom, 'light')).toEqual(CDS_WINDOW_CHROME.light);
		expect(CDS_WINDOW_CHROME.dark.backgroundColor).toBe('#0b0b0b');
		expect(CDS_WINDOW_CHROME.light.backgroundColor).toBe('#f9f9f7');
		expect(CDS_WINDOW_CHROME.light.symbolColor).toBe('#0b0b0b');
	});

	it('clears inline color variables and does not write theme colors', () => {
		withFakeDocument((style, attributes) => {
			style.set('--void-bg-0', '#161A20');
			style.set('--void-accent', '#37d6d4');
			style.set('--color-accent', '#418eff');
			const settings = normalizeAppearanceSettings(
				{
					backgroundColor: '#111111',
					accentColor: '#37d6d4',
					uiFontPreset: 'inter',
					usePointerCursors: true,
				},
				'dark'
			);
			applyAppearanceSettingsToDom(settings, 'dark');
			expect(style.has('--void-bg-0')).toBe(false);
			expect(style.has('--void-accent')).toBe(false);
			expect(style.has('--color-accent')).toBe(false);
			expect(style.get('--void-ui-font-family')).toContain('Inter');
			expect(attributes.get('data-pointer-cursors')).toBe('true');
			expect(attributes.has('data-translucent-sidebar')).toBe(false);
		});
	});
});
