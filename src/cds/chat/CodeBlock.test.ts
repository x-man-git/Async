import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CdsCodeBlock } from './CodeBlock';

vi.mock('../../colorMode', () => ({
	readDomColorScheme: () => 'dark',
}));

vi.mock('./cdsCodeHighlighter', () => ({
	highlightCdsChatCode: async () => {
		throw new Error('ssr-no-highlight');
	},
}));

describe('CdsCodeBlock', () => {
	it('renders CDS shell with language tag and copy control', () => {
		const html = renderToStaticMarkup(
			React.createElement(CdsCodeBlock, {
				code: 'const x = 1;\n',
				language: 'typescript',
			})
		);
		expect(html).toContain('data-cds="CodeBlock"');
		expect(html).toContain('cds-code-block');
		expect(html).toContain('typescript');
		expect(html).toContain('Copy code');
		expect(html).toContain('#0d0d0c');
		expect(html).toContain('cds-code-block-header');
	});

	it('table fallback keeps double-digit line nums in a dedicated gutter cell', () => {
		const code = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n');
		const html = renderToStaticMarkup(
			React.createElement(CdsCodeBlock, {
				code,
				language: 'text',
				showLineNumbers: true,
			})
		);
		/* highlighter mock throws → table fallback */
		expect(html).toContain('cds-code-block-lines');
		expect(html).toContain('>10</td>');
		expect(html).toContain('>11</td>');
		expect(html).toContain('>12</td>');
		expect(html).toContain('cds-code-block-line-num');
	});
});
