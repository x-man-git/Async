/**
 * Renderer geometry proof for the CDS reading column.
 * Loads fixtures/cds-thread-column/index.html with the real CSS cascade and
 * asserts “hi” sits on the right edge of the same ~760px column as assistant
 * + composer — not at the window’s far right (the post-#91 failure mode).
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'index.html');
const VIEWPORT = { width: 1920, height: 1080 };
const COLUMN_MAX = 760;
/** Slack for subpixel / padding / border. */
const PX = 8;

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

type Box = { x: number; y: number; width: number; height: number };

async function measure(pageUrl: string) {
	const executablePath = chromePath();
	if (!executablePath) {
		return null;
	}
	let browser: Browser | null = null;
	try {
		browser = await chromium.launch({
			executablePath,
			headless: true,
			args: ['--no-sandbox', '--disable-gpu'],
		});
		const page = await browser.newPage({ viewport: VIEWPORT });
		await page.goto(pageUrl, { waitUntil: 'load', timeout: 30_000 });
		// Wait a paint for linked stylesheets
		await page.waitForTimeout(150);
		const boxes = await page.evaluate(() => {
			const rect = (sel: string) => {
				const el = document.querySelector(sel);
				if (!el) return null;
				const r = el.getBoundingClientRect();
				return { x: r.x, y: r.y, width: r.width, height: r.height };
			};
			return {
				track: rect('[data-testid="messages-track"]'),
				userBubble: rect('[data-testid="user-bubble"]'),
				assistant: rect('[data-testid="assistant-slot"]'),
				composer: rect('[data-testid="composer"]'),
				userRow: rect('[data-testid="user-row"]'),
			};
		});
		return boxes;
	} finally {
		await browser?.close();
	}
}

function assertColumnGeometry(
	boxes: {
		track: Box | null;
		userBubble: Box | null;
		assistant: Box | null;
		composer: Box | null;
		userRow: Box | null;
	},
	label: string
) {
	expect(boxes.track, `${label}: track`).toBeTruthy();
	expect(boxes.userBubble, `${label}: user bubble`).toBeTruthy();
	expect(boxes.assistant, `${label}: assistant`).toBeTruthy();
	expect(boxes.composer, `${label}: composer`).toBeTruthy();

	const track = boxes.track!;
	const bubble = boxes.userBubble!;
	const assistant = boxes.assistant!;
	const composer = boxes.composer!;

	expect(track.width, `${label}: track width`).toBeGreaterThan(700);
	expect(track.width, `${label}: track ≤ 760`).toBeLessThanOrEqual(COLUMN_MAX + PX);

	const trackRight = track.x + track.width;
	const bubbleRight = bubble.x + bubble.width;
	const composerRight = composer.x + composer.width;

	// User bubble right-aligned in the column (flush with track/composer right).
	expect(Math.abs(bubbleRight - trackRight), `${label}: bubble vs track right`).toBeLessThanOrEqual(
		PX
	);
	expect(
		Math.abs(composerRight - trackRight),
		`${label}: composer vs track right`
	).toBeLessThanOrEqual(PX);

	// Assistant left edge on the same column (not mid-canvas drift).
	expect(Math.abs(assistant.x - track.x), `${label}: assistant vs track left`).toBeLessThanOrEqual(
		PX + 4
	);

	// Must NOT reproduce #91: bubble parked at window far-right (~1708 on 1920).
	expect(bubble.x, `${label}: bubble not window-far-right`).toBeLessThan(VIEWPORT.width - 300);
	expect(bubbleRight, `${label}: bubble inside column`).toBeLessThanOrEqual(trackRight + PX);

	// “hi” stays one horizontal line (not a tall 1ch chip).
	expect(bubble.height, `${label}: bubble height`).toBeLessThan(72);
	expect(bubble.width, `${label}: bubble width`).toBeGreaterThan(36);

	// Assistant sits under the user row (top-aligned thread, not mid-canvas hero).
	expect(assistant.y, `${label}: assistant below user`).toBeGreaterThan(bubble.y);
	expect(assistant.y - (bubble.y + bubble.height), `${label}: turn gap`).toBeLessThan(80);
}

describe('CDS thread column fixture (renderer geometry)', () => {
	const base = pathToFileURL(FIXTURE).href;

	it('short hi+reply: user bubble shares the centered 760px column with assistant + composer', async () => {
		const boxes = await measure(base);
		if (!boxes) {
			console.warn('[cds-thread-column] Chromium not found — skipping geometry proof');
			return;
		}
		assertColumnGeometry(boxes, 'short');
	}, 60_000);

	it('even with sticky wrap class forced on, user chip stays inside the column', async () => {
		const boxes = await measure(`${base}?sticky=1`);
		if (!boxes) {
			console.warn('[cds-thread-column] Chromium not found — skipping sticky geometry proof');
			return;
		}
		expect(boxes.userRow).toBeTruthy();
		assertColumnGeometry(boxes, 'sticky');
		// Sticky row itself must span the track, not shrink to the chip.
		expect(boxes.userRow!.width).toBeGreaterThan(700);
		expect(Math.abs(boxes.userRow!.width - boxes.track!.width)).toBeLessThanOrEqual(PX);
	}, 60_000);
});
