/**
 * Prove pending ToolApprovalCard keeps clay border + soft clay ring
 * under the mac-codex surface-card cascade.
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
	/* Chrome may serialize color-mix() as color(srgb r g b / a) with 0–1 channels */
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

/** Clay #cc6b49 / #d97757 — warm orange, not near-white hairline. */
function looksLikeClay(color: string): boolean {
	const rgb = parseRgb(color);
	if (!rgb || rgb.a < 0.05) return false;
	return rgb.r > 140 && rgb.g > 60 && rgb.g < 160 && rgb.b < 120 && rgb.r > rgb.g && rgb.g > rgb.b;
}

function shadowHasClay(shadow: string): boolean {
	if (/204,\s*107,\s*73|217,\s*119,\s*87|cc6b49|d97757/i.test(shadow)) return true;
	for (const m of shadow.matchAll(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/gi)) {
		const sample = `color(srgb ${m[1]} ${m[2]} ${m[3]} / ${m[4] ?? 1})`;
		if (looksLikeClay(sample)) return true;
	}
	return false;
}

describe('CDS Approval clay halo fixture', () => {
	it('pending .cds-approval-card keeps clay border + ring, not white hairline', async () => {
		const executablePath = chromePath();
		if (!executablePath) {
			console.warn('[cds-approval-halo] Chromium not found — skipping');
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
						borderTopColor: cs.borderTopColor,
						borderTopWidth: cs.borderTopWidth,
						boxShadow: cs.boxShadow,
						backgroundColor: cs.backgroundColor,
					};
				};
				return {
					pending: read('[data-testid="approval-pending"]'),
					generic: read('[data-testid="approval-generic"]'),
					attachment: document.querySelector('[data-testid="attachment-chip"]')?.getAttribute('data-cds'),
					activityLeak: document.querySelector('.ref-agent-activity')?.getAttribute('data-cds') ?? null,
				};
			});

			expect(styles.pending).toBeTruthy();
			expect(styles.pending!.borderTopWidth).not.toBe('0px');
			expect(looksLikeClay(styles.pending!.borderTopColor)).toBe(true);
			/* Soft clay outer ring is present (not shadow:none / white-only) */
			expect(styles.pending!.boxShadow).not.toBe('none');
			expect(shadowHasClay(styles.pending!.boxShadow)).toBe(true);

			expect(styles.generic).toBeTruthy();
			/* Generic surface card stays hairline (not clay) */
			expect(looksLikeClay(styles.generic!.borderTopColor)).toBe(false);

			expect(styles.attachment).toBe('AttachmentCard');
			expect(styles.activityLeak).toBeNull();
		} finally {
			await browser?.close();
		}
	}, 60_000);
});
