/**
 * Prove pending ToolApprovalCard keeps clay border + soft clay ring
 * under the mac-codex surface-card cascade, and that the command body
 * keeps inset pill chrome even when nested under .cds-prose.ref-md-root.
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'index.html');

/** Pre-fix master empty-actions height for a one-line Bash card (~139px). */
const MASTER_LOOSE_CARD_HEIGHT = 138;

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
	for (const m of shadow.matchAll(
		/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/gi
	)) {
		const sample = `color(srgb ${m[1]} ${m[2]} ${m[3]} / ${m[4] ?? 1})`;
		if (looksLikeClay(sample)) return true;
	}
	return false;
}

/** Solid CodeBlock shell #0d0d0c ≈ rgb(13,13,12) — the prose fence wipe target. */
function isSolidCodeBlockBlack(color: string): boolean {
	const rgb = parseRgb(color);
	if (!rgb || rgb.a < 0.95) return false;
	return Math.abs(rgb.r - 13) <= 1.5 && Math.abs(rgb.g - 13) <= 1.5 && Math.abs(rgb.b - 12) <= 1.5;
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
					underProse: read('[data-testid="approval-under-prose"]'),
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

			expect(styles.underProse).toBeTruthy();
			expect(looksLikeClay(styles.underProse!.borderTopColor)).toBe(true);
			expect(shadowHasClay(styles.underProse!.boxShadow)).toBe(true);

			expect(styles.generic).toBeTruthy();
			/* Generic surface card stays hairline (not clay) */
			expect(looksLikeClay(styles.generic!.borderTopColor)).toBe(false);

			expect(styles.attachment).toBe('AttachmentCard');
			expect(styles.activityLeak).toBeNull();
		} finally {
			await browser?.close();
		}
	}, 60_000);

	it('under .cds-prose.ref-md-root, command body keeps inset pill (not #0d0d0c full-bleed)', async () => {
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

			const measured = await page.evaluate(() => {
				const card = document.querySelector('[data-testid="approval-under-prose"]');
				const pre = document.querySelector('[data-testid="approval-body-under-prose"]');
				if (!card || !pre) return null;
				const cs = getComputedStyle(pre);
				const cr = card.getBoundingClientRect();
				const pr = pre.getBoundingClientRect();
				const padX = Number.parseFloat(cs.paddingLeft) + Number.parseFloat(cs.paddingRight);
				const padY = Number.parseFloat(cs.paddingTop) + Number.parseFloat(cs.paddingBottom);
				const marginX = Number.parseFloat(cs.marginLeft) + Number.parseFloat(cs.marginRight);
				return {
					paddingTop: cs.paddingTop,
					paddingLeft: cs.paddingLeft,
					marginLeft: cs.marginLeft,
					marginRight: cs.marginRight,
					marginBottom: cs.marginBottom,
					backgroundColor: cs.backgroundColor,
					borderTopWidth: cs.borderTopWidth,
					padX,
					padY,
					marginX,
					fullBleed: Math.abs(pr.left - cr.left) < 2 && Math.abs(pr.right - cr.right) < 2,
					insetLeft: pr.left - cr.left,
					insetRight: cr.right - pr.right,
				};
			});

			expect(measured).toBeTruthy();
			expect(Number.parseFloat(measured!.paddingTop)).toBeGreaterThan(0);
			expect(Number.parseFloat(measured!.paddingLeft)).toBeGreaterThan(0);
			expect(Number.parseFloat(measured!.marginLeft)).toBeGreaterThan(0);
			expect(Number.parseFloat(measured!.marginRight)).toBeGreaterThan(0);
			expect(measured!.padX).toBeGreaterThan(0);
			expect(measured!.padY).toBeGreaterThan(0);
			expect(measured!.marginX).toBeGreaterThan(0);
			expect(measured!.fullBleed).toBe(false);
			expect(measured!.insetLeft).toBeGreaterThan(8);
			expect(measured!.insetRight).toBeGreaterThan(8);
			expect(measured!.borderTopWidth).not.toBe('0px');
			expect(isSolidCodeBlockBlack(measured!.backgroundColor)).toBe(false);
		} finally {
			await browser?.close();
		}
	}, 60_000);

	it('short one-line Bash card is denser than the prior empty-actions height', async () => {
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

			const heights = await page.evaluate(() => {
				const pending = document.querySelector('[data-testid="approval-pending"]');
				const under = document.querySelector('[data-testid="approval-under-prose"]');
				const pre = pending?.querySelector('.ref-tool-approval-inline-body');
				const actions = pending?.querySelector('.ref-tool-approval-inline-actions');
				if (!pending || !under || !pre || !actions) return null;
				const pr = pre.getBoundingClientRect();
				const ar = actions.getBoundingClientRect();
				return {
					pendingH: pending.getBoundingClientRect().height,
					underH: under.getBoundingClientRect().height,
					gapBodyToActions: ar.top - pr.bottom,
					actionsPadTop: getComputedStyle(actions).paddingTop,
				};
			});

			expect(heights).toBeTruthy();
			expect(heights!.pendingH).toBeLessThan(MASTER_LOOSE_CARD_HEIGHT);
			expect(heights!.underH).toBeLessThan(MASTER_LOOSE_CARD_HEIGHT);
			/* Actions strip should sit close under the command pill */
			expect(heights!.gapBodyToActions).toBeLessThanOrEqual(8);
			expect(Number.parseFloat(heights!.actionsPadTop)).toBeLessThanOrEqual(6);
		} finally {
			await browser?.close();
		}
	}, 60_000);
});
