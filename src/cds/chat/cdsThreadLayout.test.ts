import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { computeTurnSectionSpacerPx, shouldEnableLatestTurnSpacer } from '../../agentTurnFocus';

describe('CDS thread layout contracts', () => {
	it('keeps latest-turn spacer off so first send cannot invent an empty canvas', () => {
		expect(shouldEnableLatestTurnSpacer('agent')).toBe(false);
	});

	it('returns zero spacer when the active turn already starts at the track top', () => {
		expect(
			computeTurnSectionSpacerPx({
				viewportHeight: 900,
				topPadding: 8,
				bottomPadding: 96,
				stickyTopPx: 0,
				activeTurnStartUserIndex: 0,
				renderedRows: [
					{
						rowId: 'u',
						messageIndex: 0,
						turnOwnerUserIndex: 0,
						isTurnStart: true,
						stickyUserIndex: 0,
						top: 0,
						height: 40,
						offsetTop: 0,
					},
					{
						rowId: 'a',
						messageIndex: 1,
						turnOwnerUserIndex: 0,
						isTurnStart: false,
						stickyUserIndex: null,
						top: 60,
						height: 80,
						offsetTop: 60,
					},
				],
			})
		).toBe(0);
	});

	it('declares top-aligned chat-stream track CSS (not centered hero)', () => {
		const cssPath = fileURLToPath(new URL('./cds-chat.css', import.meta.url));
		const css = readFileSync(cssPath, 'utf8');
		expect(css).toContain("[data-cds='chat-stream'].ref-messages");
		expect(css).toContain('justify-content: flex-start');
		expect(css).toContain("[data-cds='chat-stream'] .ref-messages-track");
		expect(css).toContain('align-items: stretch');
		expect(css).toContain('--cds-bg-user-message: rgba(255, 255, 255, 0.05)');
		expect(css).toContain('--cds-assistant-measure: 42rem');
		expect(css).toContain('--chat-item-gap: 10px');
		expect(css).toContain('width: min(100%, 760px)');
		/* CodeBlock line gutter must reset markdown table cell padding */
		expect(css).toContain('.cds-code-block td');
		expect(css).toContain('.cds-code-block-line-num');
		expect(css).toContain('white-space: nowrap');
		expect(css).toContain('.cds-code-block-shiki.has-line-nums .line::before');
		/* Thinking body: mono on rich children + plain-pre reset against markdown pre leaks */
		expect(css).toContain('.cds-thinking-body .cds-thinking-md');
		expect(css).toContain("font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace");
		expect(css).toContain('.cds-thinking-body > pre.cds-thinking-plain');
		expect(css).toContain('background: transparent !important');
		/* Approval command body must survive prose fence all:unset */
		expect(css).toContain('.ref-tool-approval-inline-body');
	});
});
