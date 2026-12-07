import React, { type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ChatMarkdown } from './ChatMarkdown';
import { I18nProvider } from './i18n';
import type { LiveAgentBlocksState } from './liveAgentBlocks';

vi.mock('./AgentResultCard', () => ({
	AgentResultCard: () => null,
}));

function renderChatMarkdown(props: ComponentProps<typeof ChatMarkdown>): string {
	return renderToStaticMarkup(
		React.createElement(I18nProvider, null, React.createElement(ChatMarkdown, props))
	);
}

const liveBlocksWithInterleavedThinking: LiveAgentBlocksState = {
	blocks: [
		{
			id: 'think-1',
			type: 'thinking',
			text: 'Inspect the current UI state.',
			sealed: true,
			startedAt: 1000,
			endedAt: 1400,
		},
		{
			id: 'txt-1',
			type: 'text',
			text: '我正在整理结果。',
		},
		{
			id: 'think-2',
			type: 'thinking',
			text: 'Prepare the final response.',
			startedAt: 1500,
		},
	],
};

const liveThoughtMetaThinking: NonNullable<ComponentProps<typeof ChatMarkdown>['liveThoughtMeta']> = {
	phase: 'thinking',
	elapsedSeconds: 1.2,
	streamingThinking: 'Prepare the final response.',
};

const liveThoughtMetaStreaming: NonNullable<ComponentProps<typeof ChatMarkdown>['liveThoughtMeta']> = {
	phase: 'streaming',
	elapsedSeconds: 1.2,
	streamingThinking: 'Prepare the final response.',
};

describe('ChatMarkdown live thinking status', () => {
	it('renders one CDS ThinkingAccordion tail in live preflight instead of multiple thinking rows', () => {
		const html = renderChatMarkdown({
			content: '',
			agentUi: true,
			showAgentWorking: true,
			liveAgentBlocksState: liveBlocksWithInterleavedThinking,
			liveThoughtMeta: liveThoughtMetaThinking,
			renderMode: 'preflight',
			preserveLivePreflight: true,
		});

		expect(html).toContain('data-cds="ThinkingAccordion"');
		expect(html).toContain('timeline-quiet-dots');
		expect(html).toContain('Thinking…');
		expect(html).toContain('data-live="true"');
		expect(html).toContain('cds-prose');
		expect(html).toContain('我正在整理结果');
		// Live tail may show the active streaming thought body; sealed prior chunks stay hidden.
		expect(html).toContain('Prepare the final response');
		expect(html).not.toContain('ref-preflight-thinking');
		expect(html).not.toContain('ref-thought-block');
		expect(html).not.toContain('Inspect the current UI state');
	});

	it('renders the live thinking accordion outside the preflight shell', () => {
		const html = renderChatMarkdown({
			content: '',
			agentUi: true,
			showAgentWorking: true,
			liveThoughtMeta: liveThoughtMetaThinking,
			renderMode: 'preflight',
			preserveLivePreflight: true,
		});

		expect(html).toContain('data-cds="ThinkingAccordion"');
		expect(html).not.toContain('ref-preflight-shell');
		expect(html).not.toContain('ref-preflight-thinking');
	});

	it('does not render ref-thought-block for live all-mode thinking', () => {
		const html = renderChatMarkdown({
			content: '',
			agentUi: true,
			showAgentWorking: true,
			liveAgentBlocksState: liveBlocksWithInterleavedThinking,
			liveThoughtMeta: liveThoughtMetaThinking,
		});

		expect(html).toContain('data-cds="ThinkingAccordion"');
		expect(html).toContain('Thinking…');
		expect(html).toContain('Prepare the final response');
		expect(html).not.toContain('ref-thought-block');
		expect(html).not.toContain('Inspect the current UI state');
	});

	it('settles thinking once answer prose has started streaming', () => {
		const html = renderChatMarkdown({
			content: '',
			agentUi: true,
			showAgentWorking: true,
			liveThoughtMeta: liveThoughtMetaStreaming,
			renderMode: 'preflight',
			preserveLivePreflight: true,
		});

		expect(html).toContain('data-cds="ThinkingAccordion"');
		expect(html).toContain('data-live="false"');
		expect(html).toContain('Thought for 1.2s');
		expect(html).not.toContain('timeline-quiet-dots');
		expect(html).toContain('Prepare the final response');
	});

	it('moves the thinking accordion to the outcome tail once the reply has started', () => {
		const content = [
			'先检查上下文。',
			'<tool_call tool="begin_outcome">{}</tool_call>',
			'这是正在流式输出的正式回复。',
		].join('\n');

		const preflightHtml = renderChatMarkdown({
			content,
			agentUi: true,
			showAgentWorking: true,
			liveThoughtMeta: liveThoughtMetaStreaming,
			renderMode: 'preflight',
			preserveLivePreflight: true,
		});
		const outcomeHtml = renderChatMarkdown({
			content,
			agentUi: true,
			showAgentWorking: true,
			liveThoughtMeta: liveThoughtMetaStreaming,
			renderMode: 'outcome',
			preserveLivePreflight: true,
		});

		expect(preflightHtml).not.toContain('data-cds="ThinkingAccordion"');
		expect(outcomeHtml).toContain('这是正在流式输出的正式回复。');
		expect(outcomeHtml).toContain('data-cds="ThinkingAccordion"');
		expect(outcomeHtml).toContain('Thought for 1.2s');
		expect(outcomeHtml.indexOf('这是正在流式输出的正式回复。')).toBeLessThan(
			outcomeHtml.indexOf('data-cds="ThinkingAccordion"')
		);
	});
});
