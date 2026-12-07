/**
 * Renderer geometry + CDS conversation chrome proof.
 * Loads fixtures/cds-thread-column/index.html with the real CSS cascade.
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'index.html');
const VIEWPORT = { width: 1920, height: 1080 };
const COLUMN_MAX = 760;
const ASSISTANT_MEASURE = 672;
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

async function withPage<T>(query: string, fn: (page: Page) => Promise<T>): Promise<T | null> {
	const executablePath = chromePath();
	if (!executablePath) {
		console.warn('[cds-thread-column] Chromium not found — skipping geometry proof');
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
		const qs = query.includes('=') ? query : `state=${encodeURIComponent(query)}`;
		const url = `${pathToFileURL(FIXTURE).href}?${qs}`;
		await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
		await page.waitForTimeout(150);
		return await fn(page);
	} finally {
		await browser?.close();
	}
}

async function measureBoxes(page: Page) {
	return page.evaluate(() => {
		const rect = (sel: string) => {
			const el = document.querySelector(sel);
			if (!el) return null;
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y, width: r.width, height: r.height };
		};
		const style = (sel: string, prop: string) => {
			const el = document.querySelector(sel);
			if (!el) return null;
			return getComputedStyle(el).getPropertyValue(prop).trim();
		};
		return {
			track: rect('[data-testid="messages-track"]'),
			userBubble: rect('[data-testid="user-bubble"]'),
			assistant: rect('[data-testid="assistant-slot"]'),
			assistantBody: rect('.cds-assistant-message-body'),
			composer: rect('[data-testid="composer"]'),
			userRow: rect('[data-testid="user-row"]'),
			thinking: rect('[data-testid="thinking"]'),
			userBg: style('[data-testid="user-bubble"]', 'background-color'),
			thinkingBodyFont: style('.cds-thinking-body', 'font-size'),
			thinkingBodyFamily: style('.cds-thinking-body', 'font-family'),
			itemGap: style('[data-testid="turn"]', 'gap'),
			thinkingLabel: document.querySelector('.cds-thinking-label')?.textContent ?? null,
			quietDots: document.querySelectorAll('.timeline-quiet-dots > span').length,
			userTime: document.querySelector('.cds-user-message-time')?.textContent ?? null,
			assistantTime: document.querySelector('.cds-assistant-header-time')?.textContent ?? null,
			activityTextColor: style(
				'.ref-activity-group-row--pending .ref-activity-group-row-text-cluster, .ref-agent-activity--pending .ref-agent-activity-text',
				'color'
			),
			toolCardRadius: style('[data-testid="tool-card-ok"]', 'border-radius'),
		};
	});
}

function assertColumnGeometry(
	boxes: {
		track: Box | null;
		userBubble: Box | null;
		assistant: Box | null;
		composer: Box | null;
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

	expect(Math.abs(bubbleRight - trackRight), `${label}: bubble vs track right`).toBeLessThanOrEqual(PX);
	expect(Math.abs(composerRight - trackRight), `${label}: composer vs track right`).toBeLessThanOrEqual(PX);
	expect(Math.abs(assistant.x - track.x), `${label}: assistant vs track left`).toBeLessThanOrEqual(PX + 4);
	expect(bubble.x, `${label}: bubble not window-far-right`).toBeLessThan(VIEWPORT.width - 300);
	expect(bubbleRight, `${label}: bubble inside column`).toBeLessThanOrEqual(trackRight + PX);
	expect(bubble.height, `${label}: bubble height`).toBeLessThan(72);
	expect(bubble.width, `${label}: bubble width`).toBeGreaterThan(36);
}

function parseRgba(color: string | null): { r: number; g: number; b: number; a: number } | null {
	if (!color) return null;
	const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
	if (!m) return null;
	return {
		r: Number(m[1]),
		g: Number(m[2]),
		b: Number(m[3]),
		a: m[4] == null ? 1 : Number(m[4]),
	};
}

describe('CDS thread column fixture (renderer geometry)', () => {
	it('short hi+reply: shared 760 column, ~5% bubble, times, ~10px gap, assistant ≤672 body', async () => {
		const boxes = await withPage('short-hi', measureBoxes);
		if (!boxes) return;
		assertColumnGeometry(boxes, 'short');
		expect(boxes.userTime).toBe('10:01');
		expect(boxes.assistantTime).toBe('10:01');
		const bg = parseRgba(boxes.userBg);
		expect(bg, 'user bubble rgba').toBeTruthy();
		expect(bg!.a, 'user bubble alpha ~5%').toBeGreaterThanOrEqual(0.04);
		expect(bg!.a, 'user bubble alpha ~5%').toBeLessThanOrEqual(0.07);
		expect(boxes.assistantBody?.width ?? 0).toBeLessThanOrEqual(ASSISTANT_MEASURE + PX);
		const gap = Number.parseFloat(boxes.itemGap || '');
		expect(gap).toBeGreaterThanOrEqual(9);
		expect(gap).toBeLessThanOrEqual(12);
	}, 60_000);

	it('even with sticky wrap class forced on, user chip stays inside the column', async () => {
		const boxes = await withPage('state=short-hi&sticky=1', measureBoxes);
		if (!boxes) return;
		expect(boxes.userRow).toBeTruthy();
		assertColumnGeometry(boxes, 'sticky');
		expect(boxes.userRow!.width).toBeGreaterThan(700);
		expect(Math.abs(boxes.userRow!.width - boxes.track!.width)).toBeLessThanOrEqual(PX);
	}, 60_000);

	it('streaming live thinking: Thinking… + 3 quiet dots + muted mono body', async () => {
		const boxes = await withPage('streaming', measureBoxes);
		if (!boxes) return;
		assertColumnGeometry(boxes, 'streaming');
		expect(boxes.thinkingLabel).toBe('Thinking…');
		expect(boxes.quietDots).toBe(3);
		expect(boxes.thinkingBodyFont).toMatch(/1[12]px/);
		expect(boxes.thinkingBodyFamily?.toLowerCase() ?? '').toMatch(/mono|menlo|consolas|sf mono/);
		expect(boxes.thinking?.width ?? 0).toBeGreaterThan(200);
	}, 60_000);

	it('thinking-settled: Thought for Xs once answer streams', async () => {
		const boxes = await withPage('thinking-settled', measureBoxes);
		if (!boxes) return;
		assertColumnGeometry(boxes, 'settled');
		expect(boxes.thinkingLabel).toMatch(/Thought for .+s/);
		expect(boxes.quietDots).toBe(0);
	}, 60_000);

	it('file-search-pending: activity row text is readable (not washed-out)', async () => {
		const boxes = await withPage('file-search-pending', measureBoxes);
		if (!boxes) return;
		assertColumnGeometry(boxes, 'file-search');
		const color = parseRgba(boxes.activityTextColor);
		expect(color, 'activity text color').toBeTruthy();
		// Readable on dark: channel luminance should not be near-black.
		expect(color!.r + color!.g + color!.b).toBeGreaterThan(350);
	}, 60_000);

	it('tool-cards: AgentToolCard has real chrome (radius + surface)', async () => {
		const boxes = await withPage('tool-cards', measureBoxes);
		if (!boxes) return;
		assertColumnGeometry(boxes, 'tool-cards');
		expect(boxes.toolCardRadius).toBeTruthy();
		expect(Number.parseFloat(boxes.toolCardRadius || '0')).toBeGreaterThan(0);
	}, 60_000);
});
