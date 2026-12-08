/**
 * Prove Thinking accordion body stays xs/muted/mono under the agent markdown cascade.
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

function parseRgb(color: string): { r: number; g: number; b: number } | null {
	const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
	if (!m) return null;
	return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
}

describe('CDS Thinking body fixture', () => {
	it('plain-pre thinking body is 12px muted mono, not a nested code shell', async () => {
		const executablePath = chromePath();
		if (!executablePath) {
			console.warn('[cds-thinking-body] Chromium not found — skipping');
			return;
		}
		let browser: Browser | null = null;
		try {
			browser = await chromium.launch({
				executablePath,
				headless: true,
				args: ['--no-sandbox', '--disable-gpu'],
			});
			const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
			await page.goto(pathToFileURL(FIXTURE).href, { waitUntil: 'load', timeout: 30_000 });
			await page.waitForTimeout(120);
			const styles = await page.evaluate(() => {
				const read = (sel: string) => {
					const el = document.querySelector(sel);
					if (!el) return null;
					const cs = getComputedStyle(el);
					return {
						fontSize: cs.fontSize,
						fontFamily: cs.fontFamily,
						color: cs.color,
						whiteSpace: cs.whiteSpace,
						backgroundColor: cs.backgroundColor,
						paddingTop: cs.paddingTop,
						borderRadius: cs.borderRadius,
					};
				};
				return {
					plain: read('[data-testid="thinking-plain"]'),
					md: read('[data-testid="thinking-md"]'),
					prose: read('[data-testid="assistant-prose"]'),
				};
			});

			expect(styles.plain).toBeTruthy();
			expect(styles.plain!.fontSize).toBe('12px');
			expect(styles.plain!.fontFamily.toLowerCase()).toMatch(/mono|menlo|consolas|sf mono/);
			expect(styles.plain!.whiteSpace).toBe('pre-wrap');
			expect(styles.plain!.paddingTop).toBe('0px');
			const bg = parseRgb(styles.plain!.backgroundColor);
			expect(bg).toBeTruthy();
			/* transparent / no #0d0d0c shell */
			expect(bg!.r + bg!.g + bg!.b).toBeLessThan(40);

			expect(styles.prose).toBeTruthy();
			expect(styles.prose!.fontSize).toBe('15px');
			expect(styles.prose!.fontFamily.toLowerCase()).not.toMatch(/mono|menlo|consolas/);

			expect(styles.md).toBeTruthy();
			expect(styles.md!.fontSize).toBe('12px');
			expect(styles.md!.fontFamily.toLowerCase()).toMatch(/mono|menlo|consolas|sf mono/);
		} finally {
			await browser?.close();
		}
	}, 60_000);
});
