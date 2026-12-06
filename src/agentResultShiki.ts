/**
 * Shiki line HTML for agent result cards (read / search / command output).
 * Uses the same highlighter and themes as the agent file preview.
 */
import type { BundledLanguage, ThemedToken } from 'shiki';
import {
	agentFilePreviewPathToLang,
	ensureAgentFilePreviewLang,
	getAgentFilePreviewHighlighter,
	resolveAgentFilePreviewShikiTheme,
} from './agentFilePreviewShiki';
import { readDomColorScheme } from './colorMode';

const LANG_ALIASES: Record<string, string> = {
	shell: 'bash',
	sh: 'bash',
	zsh: 'bash',
	ps1: 'powershell',
	text: 'plaintext',
	plaintext: 'plaintext',
};

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

function themedTokenHtml(token: ThemedToken): string {
	const text = escapeHtml(token.content);
	const styles: string[] = [];
	if (token.color) {
		styles.push(`color:${token.color}`);
	}
	const fontStyle = token.fontStyle ?? 0;
	if (fontStyle & 1) {
		styles.push('font-style:italic');
	}
	if (fontStyle & 2) {
		styles.push('font-weight:700');
	}
	if (styles.length === 0) {
		return text;
	}
	return `<span style="${styles.join(';')}">${text}</span>`;
}

export function languageIdFromPath(filePath: string): string {
	return agentFilePreviewPathToLang(filePath);
}

async function colorizeLines(lines: string[], languageId: string): Promise<string[] | null> {
	if (lines.length === 0) {
		return [];
	}
	const requested = LANG_ALIASES[languageId] ?? languageId;
	try {
		const lang = await ensureAgentFilePreviewLang(requested);
		const highlighter = await getAgentFilePreviewHighlighter();
		const theme = resolveAgentFilePreviewShikiTheme(readDomColorScheme());
		const { tokens } = highlighter.codeToTokens(lines.join('\n'), {
			lang: lang as BundledLanguage,
			theme,
		});
		return lines.map((_, index) => (tokens[index] ?? []).map(themedTokenHtml).join(''));
	} catch {
		return null;
	}
}

/** Highlight each line of one document, preserving grammar state across lines. */
export async function colorizeJoinedLines(lines: string[], languageId: string): Promise<string[] | null> {
	return colorizeLines(lines, languageId);
}

/**
 * Search hits can come from different files. Group by language and colorize each group once.
 */
export async function colorizeSearchMatchLines(
	lines: readonly { matchText?: string; filePath?: string }[]
): Promise<(string | null)[] | null> {
	if (lines.length === 0) {
		return [];
	}
	try {
		type Bucket = { indices: number[]; texts: string[] };
		const buckets = new Map<string, Bucket>();
		const out: (string | null)[] = new Array(lines.length).fill(null);
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]!;
			const text = line.matchText ?? '';
			if (!text) {
				out[i] = '';
				continue;
			}
			const lang = line.filePath ? languageIdFromPath(line.filePath) : 'plaintext';
			let bucket = buckets.get(lang);
			if (!bucket) {
				bucket = { indices: [], texts: [] };
				buckets.set(lang, bucket);
			}
			bucket.indices.push(i);
			bucket.texts.push(text);
		}
		for (const [lang, bucket] of buckets) {
			const parts = await colorizeLines(bucket.texts, lang);
			if (!parts) {
				continue;
			}
			for (let j = 0; j < bucket.indices.length; j++) {
				out[bucket.indices[j]!] = parts[j] ?? '';
			}
		}
		return out;
	} catch {
		return null;
	}
}
