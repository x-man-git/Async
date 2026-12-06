import type { BundledLanguage, Highlighter, ThemeRegistrationResolved } from 'shiki';
import { cdsWarmDarkTheme, cdsWarmLightTheme } from './cdsWarmShikiTheme';
import type { EffectiveColorScheme } from '../../colorMode';

type ShikiHighlighter = Highlighter;

let highlighterPromise: Promise<ShikiHighlighter> | null = null;

function asBundledLang(lang: string): BundledLanguage {
	return lang as BundledLanguage;
}

export function resolveCdsChatShikiTheme(
	colorScheme: EffectiveColorScheme
): ThemeRegistrationResolved {
	return colorScheme === 'light' ? cdsWarmLightTheme : cdsWarmDarkTheme;
}

export async function getCdsChatHighlighter(): Promise<ShikiHighlighter> {
	if (!highlighterPromise) {
		const { createHighlighter, createJavaScriptRegexEngine } = await import('shiki');
		highlighterPromise = createHighlighter({
			themes: [cdsWarmDarkTheme, cdsWarmLightTheme],
			langs: ['plaintext'],
			engine: createJavaScriptRegexEngine(),
		});
	}
	return highlighterPromise;
}

export async function ensureCdsChatLang(lang: string): Promise<string> {
	const h = await getCdsChatHighlighter();
	const normalized = (lang || 'plaintext').trim().toLowerCase() || 'plaintext';
	if (h.getLoadedLanguages().includes(normalized)) {
		return normalized;
	}
	try {
		await h.loadLanguage(asBundledLang(normalized));
		return normalized;
	} catch {
		if (!h.getLoadedLanguages().includes('plaintext')) {
			await h.loadLanguage('plaintext');
		}
		return 'plaintext';
	}
}

export async function highlightCdsChatCode(
	code: string,
	language: string,
	colorScheme: EffectiveColorScheme
): Promise<string> {
	const h = await getCdsChatHighlighter();
	const lang = await ensureCdsChatLang(language);
	const theme = resolveCdsChatShikiTheme(colorScheme);
	return h.codeToHtml(code, {
		lang,
		theme,
	});
}
