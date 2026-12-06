export type UiFontPresetId = 'apple' | 'inter' | 'segoe';
export type CodeFontPresetId = 'sfmono' | 'monospace' | 'jetbrains';
/** Kept so older settings payloads still type-check. Presets are not applied. */
export type ThemePresetId = 'async' | 'cursor' | 'graphite' | 'forest' | 'sunset';
export type ThemePresetSelectionId = ThemePresetId | 'custom';

export type AppAppearanceSettings = {
	accentColor: string;
	backgroundColor: string;
	foregroundColor: string;
	themePresetId: ThemePresetSelectionId;
	uiFontPreset: UiFontPresetId;
	codeFontPreset: CodeFontPresetId;
	translucentSidebar: boolean;
	contrast: number;
	usePointerCursors: boolean;
	uiFontSize: number;
	codeFontSize: number;
};

export type CdsWindowChrome = {
	backgroundColor: string;
	titleBarColor: string;
	symbolColor: string;
};

/**
 * Opaque CDS surfaces for native window chrome (Electron cannot read CSS variables).
 * Light: surface-0 / surface-1 / text-primary. Dark: the same roles from cds-theme.css.
 */
export const CDS_WINDOW_CHROME: Record<'light' | 'dark', CdsWindowChrome> = {
	light: {
		backgroundColor: '#f9f9f7',
		titleBarColor: '#fcfcfb',
		symbolColor: '#0b0b0b',
	},
	dark: {
		backgroundColor: '#0b0b0b',
		titleBarColor: '#151515',
		symbolColor: '#f0efec',
	},
};

const APPLE_UI_FONT_STACK =
	'-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", sans-serif';
const INTER_UI_FONT_STACK = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const SEGOE_UI_FONT_STACK = '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
const SFMONO_CODE_FONT_STACK = 'ui-monospace, "SF Mono", "SFMono-Regular", Menlo, Monaco, Consolas, monospace';
const MONOSPACE_CODE_FONT_STACK = 'ui-monospace, "Cascadia Code", Consolas, "Courier New", monospace';
const JETBRAINS_CODE_FONT_STACK = '"JetBrains Mono", "Cascadia Code", "SF Mono", Consolas, monospace';

/** Inline custom properties previously written by the theme product. Cleared so CDS stylesheets own color. */
const APPEARANCE_CHROME_CSS_VAR_KEYS: string[] = [
	'--void-bg-0',
	'--void-bg-1',
	'--void-bg-2',
	'--void-bg-3',
	'--void-fg-0',
	'--void-fg-1',
	'--void-fg-2',
	'--void-fg-3',
	'--void-accent',
	'--void-accent-contrast',
	'--void-accent-glow',
	'--void-accent-soft',
	'--void-border',
	'--void-border-soft',
	'--void-ring',
	'--void-scrollbar-track',
	'--void-scrollbar-thumb',
	'--void-scrollbar-thumb-hover',
	'--void-scrollbar-thumb-active',
	'--ref-menubar-chrome-bg',
	'--void-sidebar-fill',
	'--void-accent-cool',
	'--void-accent-warm',
	'--void-accent-assist',
	'--void-accent-cool-soft',
	'--void-accent-warm-soft',
	'--surface-tint-soft',
	'--surface-tint-strong',
	'--app-backdrop',
	'--surface-panel-bg',
	'--surface-panel-bg-strong',
	'--surface-panel-bg-soft',
	'--surface-glass-stroke',
	'--surface-search-bg',
	'--shadow-floating',
	'--shadow-toolbar',
	'--shadow-pressed',
	'--shadow-popover',
	'--shadow-accent',
	'--surface-popover-bg',
	'--surface-control-bg',
	'--surface-control-bg-hover',
	'--surface-control-bg-active',
	'--surface-code-bg',
	'--surface-bubble-user',
	'--surface-card-bg',
	'--surface-card-bg-soft',
	'--void-agent-shell-glow',
	'--void-agent-sidebar-bg',
	'--void-agent-center-bg',
	'--void-settings-backdrop-bg',
	'--void-settings-root-bg',
	'--void-settings-sidebar-bg',
	'--void-settings-main-bg',
	'--void-btn-primary-bg',
	'--void-btn-primary-border',
	'--void-btn-primary-shadow',
	'--void-btn-primary-hover-bg',
	'--void-btn-primary-hover-filter',
	'--void-btn-primary-hover-transform',
	'--void-input-bg',
	'--void-input-border',
	'--void-input-shadow',
	'--void-input-focus-border',
	'--void-input-focus-shadow',
	'--void-appearance-shell-bg',
	'--void-appearance-shell-border',
	'--void-appearance-shell-shadow',
	'--void-appearance-theme-editor-head-bg',
	'--void-appearance-settings-seg-bg',
	'--void-shadow-card',
	'--void-shadow-soft',
	'--void-thought-meta',
	'--void-thought-body',
	'--void-thought-detail',
	'--void-git-untracked',
	'--void-git-modified',
	'--void-git-added',
	'--void-git-deleted',
	'--void-git-ignored',
	'--void-agent-shell-bg',
	'--void-agent-right-bg',
	'--void-menubar-bg',
	'--void-titlebar-symbol-color',
	'--void-composer-send-bg',
	'--void-composer-send-color',
	'--void-composer-send-hover-bg',
	'--void-composer-send-hover-color',
	'--void-composer-send-border',
	'--void-composer-send-shadow',
	'--void-composer-send-hover-filter',
	'--void-composer-send-hover-transform',
	'--color-accent',
];

function clamp(n: number, min: number, max: number): number {
	return Math.min(Math.max(n, min), max);
}

function normalizeBoolean(raw: unknown, fallback: boolean): boolean {
	return typeof raw === 'boolean' ? raw : fallback;
}

function normalizeNumber(raw: unknown, fallback: number, min: number, max: number): number {
	return typeof raw === 'number' && Number.isFinite(raw) ? clamp(Math.round(raw), min, max) : fallback;
}

export function normalizeUiFontPreset(raw: unknown): UiFontPresetId {
	if (raw === 'apple' || raw === 'inter' || raw === 'segoe') {
		return raw;
	}
	return 'apple';
}

export function normalizeCodeFontPreset(raw: unknown): CodeFontPresetId {
	if (raw === 'sfmono' || raw === 'monospace' || raw === 'jetbrains') {
		return raw;
	}
	return 'sfmono';
}

function resolveUiFontFamily(preset: UiFontPresetId): string {
	if (preset === 'inter') {
		return INTER_UI_FONT_STACK;
	}
	if (preset === 'segoe') {
		return SEGOE_UI_FONT_STACK;
	}
	return APPLE_UI_FONT_STACK;
}

function resolveCodeFontFamily(preset: CodeFontPresetId): string {
	if (preset === 'jetbrains') {
		return JETBRAINS_CODE_FONT_STACK;
	}
	if (preset === 'monospace') {
		return MONOSPACE_CODE_FONT_STACK;
	}
	return SFMONO_CODE_FONT_STACK;
}

/** CDS clay / warm-gray seeds. Stored for shape compatibility; not painted onto the document. */
export function defaultAppearanceSettingsForScheme(colorScheme: 'light' | 'dark'): AppAppearanceSettings {
	const chrome = CDS_WINDOW_CHROME[colorScheme];
	return {
		accentColor: '#D97757',
		backgroundColor: chrome.backgroundColor.toUpperCase(),
		foregroundColor: chrome.symbolColor.toUpperCase(),
		themePresetId: 'async',
		uiFontPreset: 'apple',
		codeFontPreset: 'sfmono',
		translucentSidebar: false,
		contrast: 50,
		usePointerCursors: false,
		uiFontSize: 13,
		codeFontSize: 12,
	};
}

export function defaultAppearanceSettings(): AppAppearanceSettings {
	return defaultAppearanceSettingsForScheme('dark');
}

/**
 * Read legacy appearance blobs without applying theme colors.
 * Accent, background, foreground, preset, contrast, and sidebar translucency are ignored.
 */
export function normalizeAppearanceSettings(
	raw?: Partial<Record<string, unknown>> | null,
	colorScheme: 'light' | 'dark' = 'dark'
): AppAppearanceSettings {
	const defaults = defaultAppearanceSettingsForScheme(colorScheme);
	return {
		accentColor: defaults.accentColor,
		backgroundColor: defaults.backgroundColor,
		foregroundColor: defaults.foregroundColor,
		themePresetId: 'async',
		uiFontPreset: normalizeUiFontPreset(raw?.uiFontPreset ?? raw?.fontPreset),
		codeFontPreset: normalizeCodeFontPreset(raw?.codeFontPreset),
		translucentSidebar: false,
		contrast: defaults.contrast,
		usePointerCursors: normalizeBoolean(raw?.usePointerCursors, defaults.usePointerCursors),
		uiFontSize: normalizeNumber(raw?.uiFontSize, defaults.uiFontSize, 11, 18),
		codeFontSize: normalizeNumber(raw?.codeFontSize, defaults.codeFontSize, 11, 18),
	};
}

/** Native chrome follows CDS surfaces for the active scheme, not saved theme colors. */
export function nativeWindowChromeFromAppearance(
	_settings: AppAppearanceSettings,
	colorScheme: 'light' | 'dark',
	_options?: { settingsPageOpen?: boolean }
): CdsWindowChrome {
	return CDS_WINDOW_CHROME[colorScheme];
}

/**
 * Drop inline color overrides left by the theme product.
 * Fonts and the pointer-cursor preference still apply; document colors stay in CSS.
 */
export function applyAppearanceSettingsToDom(settings: AppAppearanceSettings, _colorScheme: 'light' | 'dark'): void {
	if (typeof document === 'undefined') {
		return;
	}
	const root = document.documentElement;
	for (const key of APPEARANCE_CHROME_CSS_VAR_KEYS) {
		root.style.removeProperty(key);
	}
	root.style.setProperty('--void-ui-font-family', resolveUiFontFamily(settings.uiFontPreset));
	root.style.setProperty('--void-code-font-family', resolveCodeFontFamily(settings.codeFontPreset));
	root.style.setProperty('--void-ui-font-size-px', `${settings.uiFontSize}px`);
	root.style.setProperty('--void-code-font-size-px', `${settings.codeFontSize}px`);
	root.setAttribute('data-ui-font', settings.uiFontPreset);
	root.setAttribute('data-code-font', settings.codeFontPreset);
	root.setAttribute('data-pointer-cursors', settings.usePointerCursors ? 'true' : 'false');
	root.removeAttribute('data-translucent-sidebar');
}
