/**
 * Prove CodeBlock line gutter stays tight under .ref-md-root table/td rules.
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

describe('CDS CodeBlock line gutter fixture', () => {
	it('keeps row height stable from line 9 to line 10 (no wrap explosion)', async () => {
		const executablePath = chromePath();
		if (!executablePath) {
			console.warn('[cds-code-block] Chromium not found — skipping');
			return;
		}
		let browser: Browser | null = null;
		try {
			browser = await chromium.launch({
				executablePath,
				headless: true,
				args: ['--no-sandbox', '--disable-gpu'],
			});
			const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
			await page.goto(pathToFileURL(FIXTURE).href, { waitUntil: 'load', timeout: 30_000 });
			await page.waitForTimeout(100);
			const metrics = await page.evaluate(() => {
				const h = (id: string) => {
					const el = document.querySelector(`[data-testid="${id}"]`);
					if (!el) return null;
					const r = el.getBoundingClientRect();
					return { height: r.height, width: r.width };
				};
				const pad = getComputedStyle(document.querySelector('[data-testid="ln-10"]')!).padding;
				return {
					ln9: h('ln-9'),
					ln10: h('ln-10'),
					ln14: h('ln-14'),
					pad,
				};
			});
			expect(metrics.ln9).toBeTruthy();
			expect(metrics.ln10).toBeTruthy();
			expect(metrics.ln14).toBeTruthy();
			/* Before fix: ~31 → ~50 when “10” wrapped under 8×10 table padding */
			expect(Math.abs(metrics.ln10!.height - metrics.ln9!.height)).toBeLessThanOrEqual(2);
			expect(metrics.ln10!.height).toBeLessThan(40);
			expect(metrics.pad).toMatch(/^0px/);
		} finally {
			await browser?.close();
		}
	}, 60_000);
});
