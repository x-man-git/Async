import { BrowserWindow } from 'electron';
import { CDS_WINDOW_CHROME } from '../src/appearanceSettings.js';

/** Native window chrome uses CDS surface tokens (opaque hex; Electron cannot read CSS variables). */
export const THEME_CHROME = {
	light: {
		backgroundColor: CDS_WINDOW_CHROME.light.backgroundColor,
		titleBarOverlay: {
			color: CDS_WINDOW_CHROME.light.titleBarColor,
			symbolColor: CDS_WINDOW_CHROME.light.symbolColor,
			height: 44,
		},
	},
	dark: {
		backgroundColor: CDS_WINDOW_CHROME.dark.backgroundColor,
		titleBarOverlay: {
			color: CDS_WINDOW_CHROME.dark.titleBarColor,
			symbolColor: CDS_WINDOW_CHROME.dark.symbolColor,
			height: 44,
		},
	},
} as const;

export type ThemeChromeScheme = keyof typeof THEME_CHROME;

const HEX6 = /^#[0-9a-fA-F]{6}$/;

export type NativeChromeOverride = {
	backgroundColor: string;
	titleBarColor: string;
	symbolColor: string;
};

function isHex6(s: unknown): s is string {
	return typeof s === 'string' && HEX6.test(s.trim());
}

/** Apply window background + Windows titleBarOverlay; optional hex override from renderer appearance. */
export function applyThemeChromeToWindow(
	win: BrowserWindow,
	scheme: ThemeChromeScheme,
	override?: NativeChromeOverride | null
): void {
	const c = THEME_CHROME[scheme];
	if (win.isDestroyed()) {
		return;
	}
	const bg =
		override && isHex6(override.backgroundColor) ? override.backgroundColor.trim() : c.backgroundColor;
	const barColor = override && isHex6(override.titleBarColor) ? override.titleBarColor.trim() : c.titleBarOverlay.color;
	const symColor = override && isHex6(override.symbolColor) ? override.symbolColor.trim() : c.titleBarOverlay.symbolColor;
	win.setBackgroundColor(bg);
	if (process.platform === 'win32') {
		try {
			win.setTitleBarOverlay({
				color: barColor,
				symbolColor: symColor,
				height: c.titleBarOverlay.height,
			});
		} catch {
			/* ignore */
		}
	}
}

export function applyThemeChromeToAllWindows(scheme: ThemeChromeScheme): void {
	for (const win of BrowserWindow.getAllWindows()) {
		applyThemeChromeToWindow(win, scheme);
	}
}
