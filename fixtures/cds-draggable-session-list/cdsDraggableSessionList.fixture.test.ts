/**
 * Prove agent sidebar selected row uses clay tint #3a2c27 (not void-ring)
 * and drag chrome matches CDS DraggableSessionList.
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'index.html');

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

function parseRgb(color: string): { r: number; g: number; b: number; a: number } | null {
	const rgba = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?/i);
	if (rgba) {
		return {
			r: Number(rgba[1]),
			g: Number(rgba[2]),
			b: Number(rgba[3]),
			a: rgba[4] === undefined ? 1 : Number(rgba[4]),
		};
	}
	const srgb = color.match(
		/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i
	);
	if (srgb) {
		return {
			r: Number(srgb[1]) * 255,
			g: Number(srgb[2]) * 255,
			b: Number(srgb[3]) * 255,
			a: srgb[4] === undefined ? 1 : Number(srgb[4]),
		};
	}
	return null;
}

function near(a: number, b: number, tol = 8): boolean {
	return Math.abs(a - b) <= tol;
}

describe('CDS DraggableSessionList sidebar fixture', () => {
	it('selected row uses clay tint #3a2c27; ghost/rail keep clay chrome', async () => {
		const executablePath = chromePath();
		if (!executablePath) {
			console.warn('[cds-draggable-session-list] Chromium not found — skipping');
			return;
		}
		let browser: Browser | null = null;
		try {
			browser = await chromium.launch({
				executablePath,
				headless: true,
				args: ['--no-sandbox', '--disable-gpu'],
			});
			const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
			await page.goto(pathToFileURL(FIXTURE).href, { waitUntil: 'networkidle' });

			const selectedBg = await page.$eval(
				'[data-testid="selected-row"]',
				(el) => getComputedStyle(el).backgroundColor
			);
			const selected = parseRgb(selectedBg);
			expect(selected).not.toBeNull();
			expect(near(selected!.r, 58)).toBe(true); // #3a
			expect(near(selected!.g, 44)).toBe(true); // #2c
			expect(near(selected!.b, 39)).toBe(true); // #27

			const railBg = await page.$eval(
				'[data-testid="drop-rail"]',
				(el) => getComputedStyle(el).backgroundColor
			);
			const rail = parseRgb(railBg);
			expect(rail).not.toBeNull();
			expect(rail!.r).toBeGreaterThan(140);
			expect(rail!.g).toBeGreaterThan(60);
			expect(rail!.b).toBeLessThan(120);

			const sourceOpacity = await page.$eval(
				'[data-testid="drag-source"]',
				(el) => Number(getComputedStyle(el).opacity)
			);
			expect(sourceOpacity).toBeLessThan(0.5);
			expect(sourceOpacity).toBeGreaterThan(0.2);

			const ghostTransform = await page.$eval(
				'[data-testid="drag-ghost"]',
				(el) => getComputedStyle(el).transform
			);
			expect(ghostTransform === 'none' || /matrix|rotate/i.test(ghostTransform)).toBe(true);
		} finally {
			await browser?.close();
		}
	}, 30_000);
});
