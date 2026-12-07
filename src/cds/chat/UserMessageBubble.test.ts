import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n';
import { UserMessageBubble } from './UserMessageBubble';

describe('UserMessageBubble', () => {
	it('renders MessageActions with Copy and Edit outside the bubble', () => {
		const onEdit = vi.fn();
		const html = renderToStaticMarkup(
			React.createElement(
				I18nProvider,
				null,
				React.createElement(UserMessageBubble, {
					copyText: 'hello world',
					timeLabel: '10:01',
					onEdit,
					children: React.createElement('span', null, 'hello world'),
				})
			)
		);
		expect(html).toContain('data-cds="UserMessage"');
		expect(html).toContain('cds-user-message-row');
		expect(html).toContain('cds-user-message-meta');
		expect(html).toContain('cds-user-message-time');
		expect(html).toContain('10:01');
		expect(html).toContain('data-cds="MessageActions"');
		expect(html).toContain('Copy');
		expect(html).toContain('Edit');
		expect(html).toContain('hello world');
		// Bubble is a div, not a wrapping <button> that would nest action buttons invalidly.
		expect(html).not.toMatch(/<button[^>]*class="[^"]*ref-msg-user/);
	});
});
