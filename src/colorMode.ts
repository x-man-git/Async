/** ???? `ShellColorMode` ??????????? main-src ??? */
export type AppColorMode = 'light' | 'dark' | 'system';
export type EffectiveColorScheme = 'light' | 'dark';
export type ThemeTransitionOrigin = { x: number; y: number };

export const APP_UI_STYLE = 'mac-codex';
export const COLOR_MODE_STORAGE_KEY = 'async:color-mode-v1';

/** Saved light/dark choices are ignored. The product always follows the OS. */
export function normalizeColorMode(_raw: unknown): AppColorMode {
	return 'system';
}

export function readStoredColorMode(): AppColorMode {
	return 'system';
}

export function writeStoredColorMode(_mode: AppColorMode): void {
	try {
		localStorage.setItem(COLOR_MODE_STORAGE_KEY, 'system');
	} catch {
		/* ignore */
	}
}

/** Paint `data-color-scheme` and the CDS dark hook (`data-mode` / `.dark`). */
export function applyDocumentColorScheme(
	effective: EffectiveColorScheme,
	doc: Document | null | undefined = typeof document !== 'undefined' ? document : null
): void {
	if (!doc) {
		return;
	}
	const root = doc.documentElement;
	root.classList.add('cds');
	root.setAttribute('data-ui-style', APP_UI_STYLE);
	root.setAttribute('data-color-scheme', effective);
	if (effective === 'dark') {
		root.classList.add('dark');
		root.setAttribute('data-mode', 'dark');
	} else {
		root.classList.remove('dark');
		root.removeAttribute('data-mode');
	}
}

export function readPrefersDark(): boolean {
	if (typeof window === 'undefined') {
		return true;
	}
	return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveEffectiveScheme(mode: AppColorMode, prefersDark: boolean): EffectiveColorScheme {
	if (mode === 'system') {
		return prefersDark ? 'dark' : 'light';
	}
	return mode;
}

export function readDomColorScheme(doc: Document | null | undefined = typeof document !== 'undefined' ? document : null): EffectiveColorScheme {
	if (!doc) {
		return 'dark';
	}
	return doc.documentElement.getAttribute('data-color-scheme') === 'light' ? 'light' : 'dark';
}

