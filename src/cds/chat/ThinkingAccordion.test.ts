import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '../../i18n';
import { ThinkingAccordion } from './ThinkingAccordion';

function render(props: React.ComponentProps<typeof ThinkingAccordion>): string {
	return renderToStaticMarkup(
		React.createElement(I18nProvider, null, React.createElement(ThinkingAccordion, props))
	);
}

describe('ThinkingAccordion', () => {
	it('shows quiet-dots while live, locks expansion, and offers copy-as-quote', () => {
		const html = render({
			isThinkingLive: true,
			thoughtText: 'step one',
			elapsedSeconds: 1.2,
		});
		expect(html).toContain('data-cds="ThinkingAccordion"');
		expect(html).toContain('timeline-quiet-dots');
		expect(html).toContain('Thinking…');
		expect(html).toContain('disabled');
		expect(html).toContain('grid-template-rows:1fr');
		expect(html).toContain('Copy as quote');
		expect(html).toContain('cds-thinking-plain');
	});

	it('shows Thought for Xs when done and starts collapsed when defaultCollapsed', () => {
		const html = render({
			isThinkingLive: false,
			thoughtText: 'finished reasoning',
			elapsedSeconds: 3.2,
			defaultCollapsed: true,
		});
		expect(html).toContain('Thought for 3.2s');
		expect(html).toContain('cds-thinking-dot');
		expect(html).toContain('finished reasoning');
		expect(html).toContain('grid-template-rows:0fr');
		expect(html).toContain('Copy as quote');
	});
});
