/**
 * Prove CDS ChatComposer toolbar chrome: model pill (clay dot + 8px + hairline),
 * Thinking chip on-state, rounded-lg send, and model popover selected clay/10.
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

/** Clay #cc6b49 / #d97757 */
function looksLikeClay(color: string): boolean {
	const rgb = parseRgb(color);
	if (!rgb || rgb.a < 0.05) return false;
	return rgb.r > 140 && rgb.g > 60 && rgb.g < 160 && rgb.b < 120 && rgb.r > rgb.g && rgb.g > rgb.b;
}

function parsePx(value: string): number {
	return Number.parseFloat(value) || 0;
}

describe('CDS Composer toolbar fixture', () => {
	it('model pill / thinking chip / send / popover match CDS chrome', async () => {
		const executablePath = chromePath();
		if (!executablePath) {
			console.warn('[cds-composer-toolbar] Chromium not found — skipping');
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
						borderRadius: cs.borderRadius,
						borderTopWidth: cs.borderTopWidth,
						borderTopColor: cs.borderTopColor,
						borderTopStyle: cs.borderTopStyle,
						backgroundColor: cs.backgroundColor,
						color: cs.color,
						width: cs.width,
						height: cs.height,
						boxShadow: cs.boxShadow,
					};
				};
				return {
					bar: read('[data-testid="composer-bar"]'),
					pill: read('[data-testid="model-pill"]'),
					dot: read('[data-testid="model-status-dot"]'),
					thinking: read('[data-testid="thinking-chip"]'),
					send: read('[data-testid="send-btn"]'),
					selected: read('[data-testid="model-row-selected"]'),
					check: read('[data-testid="model-check"]'),
					dd: read('[data-testid="model-dd"]'),
					attach: read('[data-testid="attachment-chip"]'),
					attachTile: read('[data-testid="attachment-tile"]'),
				};
			});

			expect(styles.bar).toBeTruthy();
			expect(styles.bar!.borderTopWidth === '0px' || styles.bar!.borderTopStyle === 'none').toBe(true);

			expect(styles.pill).toBeTruthy();
			const pillRadius = parsePx(styles.pill!.borderRadius.split(' ')[0] ?? '0');
			expect(pillRadius).toBeGreaterThanOrEqual(7);
			expect(pillRadius).toBeLessThanOrEqual(10);
			expect(styles.pill!.borderTopWidth).not.toBe('0px');

			expect(styles.dot).toBeTruthy();
			expect(looksLikeClay(styles.dot!.backgroundColor)).toBe(true);

			expect(styles.thinking).toBeTruthy();
			const thinkBg = parseRgb(styles.thinking!.backgroundColor);
			expect(thinkBg).toBeTruthy();
			/* clay/15 tint — warm, not pure grey */
			expect(thinkBg!.r).toBeGreaterThan(thinkBg!.b);
			expect(looksLikeClay(styles.thinking!.color) || thinkBg!.r > thinkBg!.g).toBe(true);

			expect(styles.send).toBeTruthy();
			expect(parsePx(styles.send!.width)).toBe(32);
			expect(parsePx(styles.send!.height)).toBe(32);
			const sendRadius = parsePx(styles.send!.borderRadius.split(' ')[0] ?? '0');
			expect(sendRadius).toBeGreaterThanOrEqual(7);
			expect(sendRadius).toBeLessThanOrEqual(10);
			expect(looksLikeClay(styles.send!.backgroundColor)).toBe(true);

			/* Real IconArrowUp SVG at CDS size-4 (16px) — not a unicode ↑ glyph */
			const sendIcon = await page.evaluate(() => {
				const el = document.querySelector('[data-testid="send-icon"]');
				if (!el) return null;
				const cs = getComputedStyle(el);
				return {
					tag: el.tagName,
					width: cs.width,
					height: cs.height,
				};
			});
			expect(sendIcon).toBeTruthy();
			expect(sendIcon!.tag).toBe('svg');
			expect(parsePx(sendIcon!.width)).toBe(16);
			expect(parsePx(sendIcon!.height)).toBe(16);

			expect(styles.selected).toBeTruthy();
			const selBg = parseRgb(styles.selected!.backgroundColor);
			expect(selBg).toBeTruthy();
			/* clay/10 over popover — warmer than neutral */
			expect(selBg!.r).toBeGreaterThan(selBg!.b + 2);
			expect(looksLikeClay(styles.check!.color)).toBe(true);

			expect(styles.dd).toBeTruthy();
			const ddRadius = parsePx(styles.dd!.borderRadius.split(' ')[0] ?? '0');
			expect(ddRadius).toBeGreaterThanOrEqual(10);

			expect(styles.attach).toBeTruthy();
			const attachRadius = parsePx(styles.attach!.borderRadius.split(' ')[0] ?? '0');
			expect(attachRadius).toBeGreaterThanOrEqual(7);
			expect(attachRadius).toBeLessThanOrEqual(12);

			/* Add content menu: Image only, with product row icon (no Skills/MCP) */
			const plusMenu = await page.evaluate(() => {
				const menu = document.querySelector('[data-testid="add-content-menu"]');
				if (!menu) return null;
				const rows = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((row) => ({
					label: row.querySelector('.ref-plus-menu-label')?.textContent?.trim() ?? '',
					hasIcon: Boolean(row.querySelector('.ref-plus-menu-ico svg')),
				}));
				return { rowCount: rows.length, rows };
			});
			expect(plusMenu).toBeTruthy();
			expect(plusMenu!.rowCount).toBe(1);
			expect(plusMenu!.rows[0]).toEqual({ label: 'Image', hasIcon: true });
			expect(await page.locator('[data-testid="menu-skills"]').count()).toBe(0);
			expect(await page.locator('[data-testid="menu-mcp"]').count()).toBe(0);

			/* Combined `/` menu: one popover with skill (./) + slash (/) rows */
			const slashMenu = await page.evaluate(() => {
				const menu = document.querySelector('[data-testid="combined-slash-menu"]');
				if (!menu) return null;
				const rows = Array.from(menu.querySelectorAll('[role="option"]')).map((row) => ({
					prefix: row.querySelector('.ref-slash-menu-slash')?.textContent?.trim() ?? '',
					label: row.querySelector('.ref-slash-menu-name-rest')?.textContent?.trim() ?? '',
				}));
				return {
					menuCount: document.querySelectorAll('.ref-slash-menu').length,
					rows,
				};
			});
			expect(slashMenu).toBeTruthy();
			expect(slashMenu!.menuCount).toBe(1);
			expect(slashMenu!.rows[0]?.prefix).toBe('./');
			expect(slashMenu!.rows.some((r) => r.prefix === '/')).toBe(true);
		} finally {
			await browser?.close();
		}
	}, 60_000);
});
