import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('CDS thread column contracts', () => {
	const cssPath = fileURLToPath(new URL('./cds-chat.css', import.meta.url));
	const css = readFileSync(cssPath, 'utf8');
	const panelPath = fileURLToPath(new URL('../../AgentChatPanel.tsx', import.meta.url));
	const panel = readFileSync(panelPath, 'utf8');

	it('pins the chat-stream track to a 760px reading column with higher specificity than mac-codex slots', () => {
		expect(css).toContain(
			":root.cds[data-ui-style='mac-codex'] .ref-center--agent-layout [data-cds='chat-stream'] .ref-messages-track"
		);
		expect(css).toContain('width: min(100%, 760px)');
		expect(css).toContain('max-width: min(100%, 760px)');
		expect(css).toContain('margin-inline: auto');
		expect(css).toContain('justify-content: flex-start');
	});

	it('hides hollow preflight rows when ChatMarkdown returns null', () => {
		expect(css).toContain(
			"[data-cds='chat-stream'] .ref-msg-preflight-row:not(:has(.ref-md-root))"
		);
		expect(css).toContain('display: none !important');
	});

	it('keeps user MessageActions out of document flow so opacity:0 cannot invent a gap', () => {
		expect(css).toMatch(
			/\.cds-user-message-row \.cds-message-actions\s*\{[^}]*position:\s*absolute/s
		);
	});

	it('skips mounting prose-only finished agent preflight rows in AgentChatPanel', () => {
		expect(panel).toContain('!assistantMessageUsesAgentToolProtocol(m.content)');
		expect(panel).toContain("composerMode === 'agent'");
		expect(panel).toContain('return null;');
		expect(panel).toContain('hollow preflight row');
	});
});
