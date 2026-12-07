import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('CDS thread column contracts', () => {
	const cssPath = fileURLToPath(new URL('./cds-chat.css', import.meta.url));
	const css = readFileSync(cssPath, 'utf8');
	const componentsPath = fileURLToPath(new URL('../cds-components.css', import.meta.url));
	const components = readFileSync(componentsPath, 'utf8');
	const panelPath = fileURLToPath(new URL('../../AgentChatPanel.tsx', import.meta.url));
	const panel = readFileSync(panelPath, 'utf8');

	it('pins the chat-stream track to a 760px reading column with higher specificity than mac-codex slots', () => {
		expect(css).toContain(
			":root.cds[data-ui-style='mac-codex'] .ref-center--agent-layout [data-cds='chat-stream'] .ref-messages-track"
		);
		expect(css).toContain('width: min(100%, 760px)');
		expect(css).toContain('max-width: min(100%, 760px)');
		expect(css).toContain('min-width: min(100%, 760px)');
		expect(css).toContain('margin-inline: auto');
		expect(css).toContain('justify-content: flex-start');
	});

	it('keeps slots capped at 760px (does not defeat mac-codex with width:100% only)', () => {
		expect(css).toContain(
			":root.cds[data-ui-style='mac-codex'] .ref-center--agent-layout [data-cds='chat-stream'] .ref-msg-slot"
		);
		// Slot rules must retain the 760px cap (belt-and-suspenders with the track).
		const slotIdx = css.indexOf(
			":root.cds[data-ui-style='mac-codex'] .ref-center--agent-layout [data-cds='chat-stream'] .ref-msg-slot"
		);
		const slotBlock = css.slice(slotIdx, slotIdx + 900);
		expect(slotBlock).toMatch(/width:\s*min\(100%,\s*760px\)/);
		expect(slotBlock).toMatch(/max-width:\s*min\(100%,\s*760px\)/);
	});

	it('forces sticky user wrap to fill the track column (no independent full-bleed center)', () => {
		expect(css).toContain(
			":root.cds[data-ui-style='mac-codex'] .ref-center--agent-layout [data-cds='chat-stream'] .ref-msg-sticky-user-wrap"
		);
		const stickyIdx = css.indexOf(
			":root.cds[data-ui-style='mac-codex'] .ref-center--agent-layout [data-cds='chat-stream'] .ref-msg-sticky-user-wrap"
		);
		const stickyBlock = css.slice(stickyIdx, stickyIdx + 400);
		expect(stickyBlock).toMatch(/align-self:\s*stretch/);
		expect(stickyBlock).toMatch(/width:\s*100%/);
		expect(stickyBlock).toMatch(/max-width:\s*100%/);
		// Must not share the slots’ independent min(100%,760)+center rule.
		expect(stickyBlock).not.toMatch(/align-self:\s*center/);
		expect(stickyBlock).not.toMatch(/width:\s*min\(100%,\s*760px\)/);
	});

	it('gates sticky latch in AgentChatPanel on viewport overflow', () => {
		expect(panel).toContain('shouldEnableStickyUserForViewport');
		expect(panel).toContain('scrollHeight: viewport.scrollHeight');
		expect(panel).toContain('clientHeight: viewport.clientHeight');
	});

	it('keeps UserMessage row at full width — bubble chrome must not paint onto the row wrapper', () => {
		expect(css).toContain("[data-cds='UserMessage']");
		expect(css).toMatch(
			/\[data-cds='UserMessage'\][\s\S]*?width:\s*100%[\s\S]*?max-width:\s*100%/
		);
		// cds-components must not apply fit-content bubble chrome to the row
		expect(components).not.toMatch(
			/:root\.cds\[data-ui-style='mac-codex'\]\[data-color-scheme\]\s+\[data-cds='UserMessage'\]/
		);
		expect(components).toContain(
			":root.cds[data-ui-style='mac-codex'][data-color-scheme] .ref-msg-user {"
		);
	});

	it('cancels pre-wrap + anywhere on the bubble chrome so short text cannot become a 1ch tall chip', () => {
		expect(css).toMatch(
			/\.cds-user-message-row \.ref-msg-user\s*\{[^}]*white-space:\s*normal/s
		);
		expect(css).toMatch(
			/\.cds-user-message-row \.ref-msg-user\s*\{[^}]*width:\s*max-content/s
		);
		expect(css).toMatch(
			/\.cds-user-message-row \.ref-msg-user-rich\s*\{[^}]*overflow-wrap:\s*break-word/s
		);
		expect(css).not.toMatch(
			/\.cds-user-message-row \.ref-msg-user-rich\s*\{[^}]*overflow-wrap:\s*anywhere/s
		);
	});

	it('hides hollow preflight rows when ChatMarkdown returns null', () => {
		expect(css).toContain(
			"[data-cds='chat-stream'] .ref-msg-preflight-row:not(:has(.ref-md-root))"
		);
		expect(css).toContain('display: none !important');
	});

	it('keeps user time + MessageActions in a compact meta row under the bubble', () => {
		expect(css).toContain('.cds-user-message-meta');
		expect(css).toContain('.cds-user-message-time');
		expect(css).toMatch(
			/\.cds-user-message-row \.cds-message-actions\s*\{[^}]*opacity:\s*0/s
		);
	});

	it('uses CDS ~5% dark user bubble fill and max-w-2xl assistant measure', () => {
		expect(css).toContain('--cds-bg-user-message: rgba(255, 255, 255, 0.05)');
		expect(css).toContain('--cds-assistant-measure: 42rem');
		expect(css).toContain('--chat-item-gap: 10px');
	});

	it('skips mounting prose-only finished agent/plan preflight rows in AgentChatPanel', () => {
		expect(panel).toContain('!assistantMessageUsesAgentToolProtocol(m.content)');
		expect(panel).toContain("liveThoughtMeta.phase !== 'done'");
		expect(panel).toContain('hasLiveThought');
		expect(panel).toContain('hollow preflight row');
		// Must not require composerMode === 'agent' only — plan prose-only turns
		// hit the same hollow-row gap.
		expect(panel).not.toMatch(
			/!assistantMessageUsesAgentToolProtocol\(m\.content\)\s*&&\s*composerMode === 'agent'/
		);
	});

	it('overrides .ref-center--chat tall tail space so CDS 28px wins', () => {
		expect(css).toContain(":root.cds .ref-center--chat");
		expect(css).toContain('--ref-chat-tail-space: 28px');
	});
});
