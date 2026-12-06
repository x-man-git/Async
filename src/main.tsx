import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppErrorBoundary } from './AppErrorBoundary';
import { applyAppearanceSettingsToDom, defaultAppearanceSettings } from './appearanceSettings';
import { applyDocumentColorScheme, readPrefersDark, resolveEffectiveScheme } from './colorMode';
import { readInitialWindowThemeSnapshot } from './initialWindowTheme';
import { I18nProvider } from './i18n';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './index.css';
import '../vendor/open-claude-ui/cds-theme.css';
import './styles/tokens.css';
import './styles/motion.css';
import './styles/mac-codex.css';
import './styles/cds-bridge.css';
import './styles/terminal-window.css';
import './cds/cds-components.css';
import './cds/chat/cds-chat.css';

const initialPrefersDark = readPrefersDark();
const initialThemeSnapshot = readInitialWindowThemeSnapshot(window.location.search, {
	prefersDark: initialPrefersDark,
});
const initialScheme = resolveEffectiveScheme('system', initialPrefersDark);
applyDocumentColorScheme(initialScheme);
applyAppearanceSettingsToDom(
	initialThemeSnapshot?.appearanceSettings ?? defaultAppearanceSettings(),
	initialScheme
);
const userAgentData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
const platformRaw = userAgentData?.platform ?? navigator.platform ?? navigator.userAgent;
const platform = /win/i.test(platformRaw) ? 'win32' : /mac/i.test(platformRaw) ? 'darwin' : 'linux';
document.documentElement.setAttribute('data-platform', platform);

function readAppSurfaceFromUrl(): 'agent' | undefined {
	try {
		const s = new URLSearchParams(window.location.search).get('surface');
		// Legacy `surface=editor` collapses to the agent-only workspace.
		if (s === 'agent' || s === 'editor') {
			return 'agent';
		}
	} catch {
		/* ignore */
	}
	return undefined;
}

function readBrowserWindowFlagFromUrl(): boolean {
	try {
		return new URLSearchParams(window.location.search).get('browserWindow') === '1';
	} catch {
		return false;
	}
}

function readTerminalWindowFlagFromUrl(): boolean {
	try {
		return new URLSearchParams(window.location.search).get('terminalWindow') === '1';
	} catch {
		return false;
	}
}

function readTerminalStartPageFlagFromUrl(): boolean {
	try {
		return new URLSearchParams(window.location.search).get('startPage') === '1';
	} catch {
		return false;
	}
}

const appSurface = readAppSurfaceFromUrl();
const browserWindow = readBrowserWindowFlagFromUrl();
const terminalWindow = readTerminalWindowFlagFromUrl();
const terminalStartPage = readTerminalStartPageFlagFromUrl();

createRoot(document.getElementById('root')!).render(
	<StrictMode>
		<AppErrorBoundary>
			<I18nProvider>
				<App
					appSurface={appSurface}
					browserWindow={browserWindow}
					initialThemeSnapshot={initialThemeSnapshot}
					terminalWindow={terminalWindow}
					terminalStartPage={terminalStartPage}
				/>
			</I18nProvider>
		</AppErrorBoundary>
	</StrictMode>
);
