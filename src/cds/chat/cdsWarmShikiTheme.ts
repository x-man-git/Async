/**
 * Warm, low-contrast Shiki theme for CDS chat code blocks.
 * Background #0d0d0c is the documented CDS exception to “no pure black”.
 * Keywords use clay/warm neutrals — never GitHub-blue keyword chrome.
 */
import type { ThemeRegistrationResolved } from 'shiki';

export const CDS_CODE_BG = '#0d0d0c';

export const cdsWarmDarkTheme = {
	name: 'cds-warm-dark',
	displayName: 'CDS Warm Dark',
	type: 'dark',
	colors: {
		'editor.background': CDS_CODE_BG,
		'editor.foreground': '#e8e4dc',
		'editorLineNumber.foreground': '#6a655c',
		'editorLineNumber.activeForeground': '#9a958a',
	},
	tokenColors: [
		{ scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#8a8578', fontStyle: 'italic' } },
		{ scope: ['string', 'string.quoted', 'string.template'], settings: { foreground: '#c9a882' } },
		{ scope: ['constant.numeric', 'constant.language', 'constant.character'], settings: { foreground: '#d4a574' } },
		{
			scope: [
				'keyword',
				'keyword.control',
				'keyword.operator.new',
				'storage.type',
				'storage.modifier',
				'keyword.other',
			],
			settings: { foreground: '#d97757' },
		},
		{ scope: ['entity.name.function', 'support.function', 'meta.function-call'], settings: { foreground: '#e0c8a8' } },
		{ scope: ['entity.name.type', 'entity.name.class', 'support.type', 'support.class'], settings: { foreground: '#c4b89a' } },
		{ scope: ['variable', 'variable.other', 'variable.parameter'], settings: { foreground: '#e8e4dc' } },
		{ scope: ['entity.name.tag', 'meta.tag'], settings: { foreground: '#cc6b49' } },
		{ scope: ['entity.other.attribute-name'], settings: { foreground: '#b8a88c' } },
		{ scope: ['punctuation', 'meta.brace'], settings: { foreground: '#9a958a' } },
		{ scope: ['support.constant', 'constant.other'], settings: { foreground: '#c9a882' } },
		{ scope: ['markup.heading'], settings: { foreground: '#e8e4dc', fontStyle: 'bold' } },
		{ scope: ['markup.italic'], settings: { fontStyle: 'italic' } },
		{ scope: ['markup.bold'], settings: { fontStyle: 'bold' } },
		{ scope: ['invalid'], settings: { foreground: '#e07070' } },
	],
} as unknown as ThemeRegistrationResolved;

export const cdsWarmLightTheme = {
	name: 'cds-warm-light',
	displayName: 'CDS Warm Light',
	type: 'light',
	colors: {
		'editor.background': '#f4f1ea',
		'editor.foreground': '#2a2824',
		'editorLineNumber.foreground': '#9a958a',
		'editorLineNumber.activeForeground': '#6a655c',
	},
	tokenColors: [
		{ scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#8a8578', fontStyle: 'italic' } },
		{ scope: ['string', 'string.quoted', 'string.template'], settings: { foreground: '#8b6b3d' } },
		{ scope: ['constant.numeric', 'constant.language', 'constant.character'], settings: { foreground: '#9a6b3a' } },
		{
			scope: [
				'keyword',
				'keyword.control',
				'keyword.operator.new',
				'storage.type',
				'storage.modifier',
				'keyword.other',
			],
			settings: { foreground: '#c6613f' },
		},
		{ scope: ['entity.name.function', 'support.function', 'meta.function-call'], settings: { foreground: '#5c5346' } },
		{ scope: ['entity.name.type', 'entity.name.class', 'support.type', 'support.class'], settings: { foreground: '#6b5e4a' } },
		{ scope: ['variable', 'variable.other', 'variable.parameter'], settings: { foreground: '#2a2824' } },
		{ scope: ['entity.name.tag', 'meta.tag'], settings: { foreground: '#c6613f' } },
		{ scope: ['entity.other.attribute-name'], settings: { foreground: '#6b5e4a' } },
		{ scope: ['punctuation', 'meta.brace'], settings: { foreground: '#8a8578' } },
		{ scope: ['support.constant', 'constant.other'], settings: { foreground: '#8b6b3d' } },
		{ scope: ['markup.heading'], settings: { foreground: '#2a2824', fontStyle: 'bold' } },
		{ scope: ['markup.italic'], settings: { fontStyle: 'italic' } },
		{ scope: ['markup.bold'], settings: { fontStyle: 'bold' } },
		{ scope: ['invalid'], settings: { foreground: '#b33a3a' } },
	],
} as unknown as ThemeRegistrationResolved;
