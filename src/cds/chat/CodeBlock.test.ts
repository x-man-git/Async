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
	});
});
