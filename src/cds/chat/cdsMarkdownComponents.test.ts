import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { describe, expect, it, vi } from 'vitest';
import { cdsMarkdownComponents } from './cdsMarkdownComponents';

vi.mock('../../colorMode', () => ({
	readDomColorScheme: () => 'dark',
}));

vi.mock('./cdsCodeHighlighter', () => ({
	highlightCdsChatCode: async () => {
		throw new Error('ssr-no-highlight');
	},
}));

describe('cdsMarkdownComponents', () => {
	it('renders editorial link accent and CDS code fences', () => {
		const md = ['Hello [docs](https://example.com).', '', '```ts', 'const a = 1;', '```'].join('\n');
		const html = renderToStaticMarkup(
			React.createElement(
				ReactMarkdown,
				{ remarkPlugins: [remarkGfm], components: cdsMarkdownComponents },
				md
			)
		);
		expect(html).toContain('cds-prose-link');
		expect(html).toContain('data-cds="CodeBlock"');
		expect(html).toContain('ts');
		expect(html).toContain('const a = 1;');
	});

	it('renders inline code with CDS ghost fill class', () => {
		const html = renderToStaticMarkup(
			React.createElement(
				ReactMarkdown,
				{ remarkPlugins: [remarkGfm], components: cdsMarkdownComponents },
				'Use `token` here.'
			)
		);
		expect(html).toContain('cds-inline-code');
		expect(html).toContain('token');
	});
});
