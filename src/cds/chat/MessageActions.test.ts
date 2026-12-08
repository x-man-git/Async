import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n';
import { MessageActions } from './MessageActions';

function render(props: React.ComponentProps<typeof MessageActions>): string {
	return renderToStaticMarkup(
		React.createElement(I18nProvider, null, React.createElement(MessageActions, props))
	);
}

describe('MessageActions', () => {
	it('assistant toolbar is Copy only — no thumbs / like-dislike', () => {
		const html = render({
			text: 'hello assistant',
			ariaLabel: 'Assistant message actions',
		});
		expect(html).toContain('data-cds="MessageActions"');
		expect(html).toContain('Copy');
		expect(html).not.toContain('Edit');
		expect(html).not.toContain('👍');
		expect(html).not.toContain('👎');
		expect(html).not.toMatch(/like|dislike|thumbs/i);
		expect(html.match(/<button/g)?.length).toBe(1);
	});

	it('user toolbar keeps Copy + Edit when onEdit is provided', () => {
		const html = render({
			text: 'hello user',
			onEdit: vi.fn(),
			ariaLabel: 'User message actions',
		});
		expect(html).toContain('Copy');
		expect(html).toContain('Edit');
		expect(html.match(/<button/g)?.length).toBe(2);
	});
});
