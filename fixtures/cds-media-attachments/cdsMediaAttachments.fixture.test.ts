/**
 * Render real CDS attachment components with product CSS and capture screenshots.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { AttachmentCard } from '../../src/cds/chat/AttachmentCard';
import { MediaLightboxViewer } from '../../src/cds/chat/MediaLightboxViewer';
import { UserMessageBubble } from '../../src/cds/chat/UserMessageBubble';
import { I18nProvider } from '../../src/i18n';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const THUMB = readFileSync(resolve(HERE, 'thumb.png'));
const THUMB_URL = `data:image/png;base64,${THUMB.toString('base64')}`;

function resolveArtifactsDir(): { dir: string; ephemeral: boolean } {
	const explicit = process.env.ASYNC_CDS_ARTIFACTS_DIR?.trim();
	if (explicit) {
		mkdirSync(explicit, { recursive: true });
		return { dir: explicit, ephemeral: false };
	}
	return {
		dir: mkdtempSync(join(tmpdir(), 'async-cds-media-')),
		ephemeral: true,
	};
}

function chromePath(): string | undefined {
	const candidates = [
		process.env.CHROME_PATH,
		process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
		'/usr/local/bin/google-chrome',
		'/usr/bin/google-chrome',
		'/usr/bin/chromium',
		'/usr/bin/chromium-browser',
	].filter(Boolean) as string[];
	try {
		const fromPw = chromium.executablePath();
		if (fromPw) candidates.unshift(fromPw);
	} catch {
		/* bundled chromium may be absent */
	}
	return candidates.find((p) => existsSync(p));
}

function cssLinks(): string {
	const hrefs = [
		'src/index.css',
		'vendor/open-claude-ui/cds-theme.css',
		'src/styles/tokens.css',
		'src/styles/mac-codex.css',
		'src/styles/cds-bridge.css',
		'src/cds/cds-components.css',
		'src/cds/chat/cds-chat.css',
	];
	return hrefs
		.map((h) => `<link rel="stylesheet" href="${pathToFileURL(resolve(ROOT, h)).href}" />`)
		.join('\n');
}

function composerSection(): string {
	const imageTile = renderToStaticMarkup(
		React.createElement(AttachmentCard, {
			id: 'img',
			path: 'dashboard-mockup.png',
			sizeBytes: 47 * 1024,
			layout: 'tile',
			thumbnailUrl: THUMB_URL,
			onRemove: () => undefined,
		})
	);
	const videoTile = renderToStaticMarkup(
		React.createElement(AttachmentCard, {
			id: 'vid',
			path: 'demo-recording.mp4',
			sizeBytes: 12.4 * 1024 * 1024,
			layout: 'tile',
			onRemove: () => undefined,
		})
	);
	const audioTile = renderToStaticMarkup(
		React.createElement(AttachmentCard, {
			id: 'aud',
			path: 'voice-note.mp3',
			sizeBytes: 820 * 1024,
			layout: 'tile',
			onRemove: () => undefined,
		})
	);
	return `
<section data-testid="composer-pending" style="max-width:720px;padding:8px 4px 0">
  <p class="fixture-label">Composer pending attachments — image thumbnail + video + audio; toolbar is + Add content + send only</p>
  <div class="ref-capsule ref-capsule--stacked-chat" data-cds="ChatComposer" style="overflow:visible">
    <div class="ref-composer-stacked-body">
      <div class="cds-composer-attachments" data-cds-composer-attachments="">
        ${imageTile}${videoTile}${audioTile}
      </div>
      <div class="ref-capsule-input ref-capsule-input--stacked-chat" contenteditable="true"
           data-placeholder="Make the UI match this mockup">Make the UI match this mockup</div>
    </div>
    <div class="ref-capsule-bar ref-capsule-bar--stacked">
      <div class="ref-capsule-bar-start">
        <button type="button" class="ref-add-content-btn" data-cds="AddContentButton">
          <svg class="ref-add-content-btn-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg>
          <span class="ref-add-content-btn-label">Add content</span>
        </button>
      </div>
      <div class="ref-capsule-bar-end">
        <button type="button" class="ref-send-btn" data-cds="SendButton" aria-label="Send">
          <svg class="ref-send-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
        </button>
      </div>
    </div>
  </div>
</section>`;
}

function sentMessagesSection(): string {
	const imageInner = renderToStaticMarkup(
		React.createElement(
			'button',
			{ type: 'button', className: 'cds-user-attachment-image-btn' },
			React.createElement('img', {
				src: THUMB_URL,
				alt: '',
				className: 'cds-user-attachment-image',
			})
		)
	);
	const videoCard = renderToStaticMarkup(
		React.createElement(AttachmentCard, {
			path: 'demo-recording.mp4',
			sizeBytes: 12.4 * 1024 * 1024,
			layout: 'message',
		})
	);
	const audioCard = renderToStaticMarkup(
		React.createElement(AttachmentCard, {
			path: 'voice-note.mp3',
			sizeBytes: 820 * 1024,
			layout: 'message',
			audioUrl: 'data:audio/mpeg;base64,//uQx',
		})
	);
	const bubbleWithImage = renderToStaticMarkup(
		React.createElement(
			I18nProvider,
			null,
			React.createElement(UserMessageBubble, {
				copyText: 'Make the UI match this mockup',
				timeLabel: '11:05',
				attachments: React.createElement('div', {
					className: 'cds-user-message-attachments',
					dangerouslySetInnerHTML: { __html: imageInner },
				}),
				children: React.createElement(
					'div',
					{ className: 'ref-msg-user-rich', 'data-cds': 'user-message-rich' },
					React.createElement(
						'span',
						{ className: 'ref-msg-user-rich-text' },
						'Make the UI match this mockup'
					)
				),
			})
		)
	);
	const bubbleVideo = renderToStaticMarkup(
		React.createElement(
			I18nProvider,
			null,
			React.createElement(UserMessageBubble, {
				copyText: 'Summarize these',
				timeLabel: '11:06',
				attachments: React.createElement('div', {
					className: 'cds-user-message-attachments',
					dangerouslySetInnerHTML: { __html: videoCard + audioCard },
				}),
				children: React.createElement(
					'div',
					{ className: 'ref-msg-user-rich', 'data-cds': 'user-message-rich' },
					React.createElement('span', { className: 'ref-msg-user-rich-text' }, 'Summarize these')
				),
			})
		)
	);
	return `
<section data-testid="sent-messages" style="max-width:720px;margin-left:auto;display:flex;flex-direction:column;gap:28px;align-items:stretch">
  <p class="fixture-label">Sent user messages — image thumbnail / video card / audio player above bubble</p>
  ${bubbleWithImage}
  ${bubbleVideo}
</section>`;
}

function lightboxSection(): string {
	const shell = renderToStaticMarkup(
		React.createElement(MediaLightboxViewer, {
			isOpen: true,
			initialIndex: 0,
			onClose: () => undefined,
			items: [
				{ id: '1', url: THUMB_URL, alt: 'dashboard-mockup.png', kind: 'image' },
				{
					id: '2',
					url: THUMB_URL,
					alt: 'demo-recording.mp4',
					kind: 'video',
				},
			],
		})
	);
	return `
<section data-testid="lightbox-host" style="position:relative;width:100%;height:720px;border-radius:16px;overflow:hidden;background:#0a0a0a">
  <p class="fixture-label" style="position:absolute;z-index:90;left:16px;top:8px;pointer-events:none">Media lightbox — image preview (gallery)</p>
  <div data-testid="lightbox-root" style="position:absolute;inset:0">${shell}</div>
</section>`;
}

function buildHtml(): string {
	return `<!doctype html>
<html class="cds dark" data-ui-style="mac-codex" data-color-scheme="dark" data-mode="dark" lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>CDS media attachments fixture</title>
${cssLinks()}
<style>
  body { margin: 24px; background: #0b0b0b; color: #fff; }
  .fixture-wrap { max-width: 900px; display: flex; flex-direction: column; gap: 36px; }
  .fixture-label { margin: 0 0 10px; font: 11px/1.2 ui-monospace, monospace; color: rgba(255,255,255,0.4); }
  .ref-send-btn .ref-send-icon { display:block; width:16px; height:16px; }
  /* Contain lightbox inside fixture stage (cqw/cqh relative to this box) */
  [data-testid="lightbox-root"] .cds-media-lightbox {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
</head>
<body>
<div class="fixture-wrap">
${composerSection()}
${sentMessagesSection()}
${lightboxSection()}
</div>
</body>
</html>`;
}

describe('CDS media attachments fixture', () => {
	it('renders real AttachmentCard / UserMessageBubble / lightbox and saves screenshots', async () => {
		const { dir: artifactsDir, ephemeral } = resolveArtifactsDir();
		let browser: Browser | null = null;
		try {
			const htmlPath = join(artifactsDir, 'index.generated.html');
			writeFileSync(htmlPath, buildHtml(), 'utf8');

			const executablePath = chromePath();
			if (!executablePath) {
				console.warn('[cds-media-attachments] Chromium not found — skipping screenshots');
				expect(buildHtml()).toContain('data-cds="MessageAttachmentsFile"');
				return;
			}

			browser = await chromium.launch({
				executablePath,
				headless: true,
				args: ['--no-sandbox', '--disable-gpu'],
			});
			const page = await browser.newPage({
				viewport: { width: 1100, height: 1600 },
				deviceScaleFactor: 2,
			});
			await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load', timeout: 60_000 });
			await page.waitForTimeout(200);

			const composer = page.locator('[data-testid="composer-pending"]');
			await composer.screenshot({
				path: join(artifactsDir, 'media-attachments-composer-pending.png'),
			});

			const sent = page.locator('[data-testid="sent-messages"]');
			await sent.screenshot({
				path: join(artifactsDir, 'media-attachments-sent-messages.png'),
			});

			const lightbox = page.locator('[data-testid="lightbox-host"]');
			await lightbox.screenshot({
				path: join(artifactsDir, 'media-attachments-lightbox-image.png'),
			});

			expect(existsSync(join(artifactsDir, 'media-attachments-composer-pending.png'))).toBe(true);
			expect(existsSync(join(artifactsDir, 'media-attachments-sent-messages.png'))).toBe(true);
			expect(existsSync(join(artifactsDir, 'media-attachments-lightbox-image.png'))).toBe(true);

			const cds = await page.evaluate(() => ({
				files: document.querySelectorAll('[data-cds="MessageAttachmentsFile"]').length,
				composerBar: Boolean(document.querySelector('[data-cds="AddContentButton"]')),
				send: Boolean(document.querySelector('[data-cds="SendButton"]')),
				user: Boolean(document.querySelector('[data-cds="UserMessage"]')),
				lightbox: Boolean(document.querySelector('.cds-media-lightbox')),
			}));
			expect(cds.files).toBeGreaterThanOrEqual(5);
			expect(cds.composerBar).toBe(true);
			expect(cds.send).toBe(true);
			expect(cds.user).toBe(true);
			expect(cds.lightbox).toBe(true);
		} finally {
			await browser?.close();
			if (ephemeral) {
				rmSync(artifactsDir, { recursive: true, force: true });
			}
		}
	}, 90_000);
});
