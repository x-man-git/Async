import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
	applyAppearanceSettingsToDom,
	defaultAppearanceSettings,
	nativeWindowChromeFromAppearance,
	type AppAppearanceSettings,
} from '../appearanceSettings';
import { useAppColorScheme } from '../useAppColorScheme';
import { type AppColorMode } from '../colorMode';
import {
	persistInitialWindowThemeSnapshot,
	type InitialWindowThemeSnapshot,
} from '../initialWindowTheme';
import type { AppLocale, TFunction } from '../i18n';
import type {
	AppShellChromeCoreValue,
	AppShellChromeLayoutValue,
	AppShellChromeThemeValue,
	AppShellSettingsValue,
	AppShellWorkspaceValue,
} from '../app/appShellContexts';
import type { ShellLayoutMode } from '../app/shellLayoutStorage';
import type { useSettings } from './useSettings';

type SettingsHook = ReturnType<typeof useSettings>;

export type UseAppShellSlicesParams = {
	shell: NonNullable<Window['asyncShell']> | undefined;
	t: TFunction;
	setLocale: (locale: AppLocale) => void;
	locale: AppLocale;

	initialThemeSnapshot: InitialWindowThemeSnapshot | null;

	layoutPinnedBySurface: boolean;
	appSurface: ShellLayoutMode | undefined;
	shellLayoutStorageKey: string;
	sidebarLayoutStorageKey: string;

	workspaceManager: AppShellWorkspaceValue;
	settings: SettingsHook;
};

export type UseAppShellSlicesResult = {
	chromeCoreSlice: AppShellChromeCoreValue;
	chromeLayoutSlice: AppShellChromeLayoutValue;
	chromeThemeSlice: AppShellChromeThemeValue;
	workspaceSlice: AppShellWorkspaceValue;
	settingsSlice: AppShellSettingsValue;

	colorMode: AppColorMode;
	setColorMode: Dispatch<SetStateAction<AppColorMode>>;
	appearanceSettings: AppAppearanceSettings;
	setAppearanceSettings: Dispatch<SetStateAction<AppAppearanceSettings>>;
	effectiveScheme: 'light' | 'dark';
};

/**
 * 顶层 `App` 组件中 5 个 slice 的组装与跨 slice 的主题级联 effect。
 *
 * 行为与原 App 函数体一致：
 *  - colorMode stays `system`; effectiveScheme follows prefers-color-scheme.
 *  - 主题级联 effect：同步字体 DOM 属性、清除历史颜色覆盖，并用 CDS 表面色写主进程 chrome。
 *  - 5 个 useMemo slice 按"窄 context"原则切分，避免 git 大对象更新触发外围组件重渲染。
 */
export function useAppShellSlices(params: UseAppShellSlicesParams): UseAppShellSlicesResult {
	const {
		shell,
		t,
		setLocale,
		locale,
		initialThemeSnapshot,
		layoutPinnedBySurface,
		appSurface,
		shellLayoutStorageKey,
		sidebarLayoutStorageKey,
		workspaceManager,
		settings,
	} = params;

	const [colorMode, setColorMode] = useState<AppColorMode>('system');
	const [appearanceSettings, setAppearanceSettings] = useState<AppAppearanceSettings>(
		() => initialThemeSnapshot?.appearanceSettings ?? defaultAppearanceSettings()
	);
	const { effectiveScheme, setTransitionOrigin } = useAppColorScheme({ colorMode });

	// Fonts only. Color variables are cleared so CDS stylesheets own the document.
	useEffect(() => {
		applyAppearanceSettingsToDom(appearanceSettings, effectiveScheme);
		persistInitialWindowThemeSnapshot({
			colorMode,
			effectiveScheme,
			appearanceSettings,
		});
		if (!shell) {
			return;
		}
		const c = nativeWindowChromeFromAppearance(appearanceSettings, effectiveScheme, {
			settingsPageOpen: settings.settingsPageOpen,
		});
		void shell.invoke('theme:applyChrome', {
			scheme: effectiveScheme,
			backgroundColor: c.backgroundColor,
			titleBarColor: c.titleBarColor,
			symbolColor: c.symbolColor,
		});
	}, [shell, colorMode, appearanceSettings, effectiveScheme, settings.settingsPageOpen]);

	const [ipcOk, setIpcOk] = useState<string>('…');

	const {
		workspace,
		setWorkspace,
		workspaceFileListRef,
		workspaceFileListVersion,
		ensureWorkspaceFileListLoaded,
		searchFiles,
		homeRecents,
		setHomeRecents,
		folderRecents,
		setFolderRecents,
		workspaceAliases,
		setWorkspaceAliases,
		hiddenAgentWorkspacePaths,
		setHiddenAgentWorkspacePaths,
		collapsedAgentWorkspacePaths,
		setCollapsedAgentWorkspacePaths,
	} = workspaceManager;

	const {
		modelProviders,
		defaultModel,
		modelEntries,
		enabledModelIds,
		thinkingByModelId,
		setThinkingByModelId,
		providerIdentity,
		setProviderIdentity,
		hasSelectedModel,
		modelPickerItems,
		modelPillLabel,
		agentCustomization,
		setAgentCustomization,
		refreshWorkspaceDiskSkills,
		mergedAgentCustomization,
		onChangeMergedAgentCustomization,
		mcpServers,
		setMcpServers,
		mcpStatuses,
		setMcpStatuses,
		settingsPageOpen,
		setSettingsPageOpen,
		settingsInitialNav,
		settingsOpenPending,
		openSettingsPage: openSettingsPageBase,
		onPickDefaultModel,
		onChangeModelEntries,
		onChangeModelProviders,
		onRefreshMcpStatuses,
		onStartMcpServer,
		onStopMcpServer,
		onRestartMcpServer,
		applyLoadedSettings,
		teamSettings,
		setTeamSettings,
		botIntegrations,
		setBotIntegrations,
	} = settings;

	const chromeCoreSlice = useMemo(
		(): AppShellChromeCoreValue => ({ shell, t, setLocale, locale }),
		[shell, t, setLocale, locale]
	);

	const chromeLayoutSlice = useMemo(
		(): AppShellChromeLayoutValue => ({
			ipcOk,
			setIpcOk,
			layoutPinnedBySurface,
			appSurface,
			shellLayoutStorageKey,
			sidebarLayoutStorageKey,
		}),
		[
			ipcOk,
			setIpcOk,
			layoutPinnedBySurface,
			appSurface,
			shellLayoutStorageKey,
			sidebarLayoutStorageKey,
		]
	);

	const chromeThemeSlice = useMemo(
		(): AppShellChromeThemeValue => ({
			colorMode,
			setColorMode,
			appearanceSettings,
			setAppearanceSettings,
			effectiveScheme,
			setTransitionOrigin,
		}),
		[
			colorMode,
			setColorMode,
			appearanceSettings,
			setAppearanceSettings,
			effectiveScheme,
			setTransitionOrigin,
		]
	);

	const workspaceSlice = useMemo(
		(): AppShellWorkspaceValue => ({
			workspace,
			setWorkspace,
			workspaceFileListRef,
			workspaceFileListVersion,
			ensureWorkspaceFileListLoaded,
			searchFiles,
			homeRecents,
			setHomeRecents,
			folderRecents,
			setFolderRecents,
			workspaceAliases,
			setWorkspaceAliases,
			hiddenAgentWorkspacePaths,
			setHiddenAgentWorkspacePaths,
			collapsedAgentWorkspacePaths,
			setCollapsedAgentWorkspacePaths,
		}),
		[
			workspace,
			setWorkspace,
			workspaceFileListRef,
			workspaceFileListVersion,
			ensureWorkspaceFileListLoaded,
			searchFiles,
			homeRecents,
			setHomeRecents,
			folderRecents,
			setFolderRecents,
			workspaceAliases,
			setWorkspaceAliases,
			hiddenAgentWorkspacePaths,
			setHiddenAgentWorkspacePaths,
			collapsedAgentWorkspacePaths,
			setCollapsedAgentWorkspacePaths,
		]
	);

	const settingsSlice = useMemo(
		(): AppShellSettingsValue => ({
			modelProviders,
			defaultModel,
			modelEntries,
			enabledModelIds,
			thinkingByModelId,
			setThinkingByModelId,
			providerIdentity,
			setProviderIdentity,
			hasSelectedModel,
			modelPickerItems,
			modelPillLabel,
			agentCustomization,
			setAgentCustomization,
			refreshWorkspaceDiskSkills,
			mergedAgentCustomization,
			onChangeMergedAgentCustomization,
			teamSettings,
			setTeamSettings,
			botIntegrations,
			setBotIntegrations,
			mcpServers,
			setMcpServers,
			mcpStatuses,
			setMcpStatuses,
			settingsPageOpen,
			setSettingsPageOpen,
			settingsInitialNav,
			settingsOpenPending,
			openSettingsPageBase,
			onPickDefaultModel,
			onChangeModelEntries,
			onChangeModelProviders,
			onRefreshMcpStatuses,
			onStartMcpServer,
			onStopMcpServer,
			onRestartMcpServer,
			applyLoadedSettings,
		}),
		[
			modelProviders,
			defaultModel,
			modelEntries,
			enabledModelIds,
			thinkingByModelId,
			setThinkingByModelId,
			providerIdentity,
			setProviderIdentity,
			hasSelectedModel,
			modelPickerItems,
			modelPillLabel,
			agentCustomization,
			setAgentCustomization,
			refreshWorkspaceDiskSkills,
			mergedAgentCustomization,
			onChangeMergedAgentCustomization,
			botIntegrations,
			setBotIntegrations,
			mcpServers,
			setMcpServers,
			mcpStatuses,
			setMcpStatuses,
			settingsPageOpen,
			setSettingsPageOpen,
			settingsInitialNav,
			settingsOpenPending,
			openSettingsPageBase,
			onPickDefaultModel,
			onChangeModelEntries,
			onChangeModelProviders,
			onRefreshMcpStatuses,
			onStartMcpServer,
			onStopMcpServer,
			onRestartMcpServer,
			applyLoadedSettings,
			teamSettings,
			setTeamSettings,
		]
	);

	return {
		chromeCoreSlice,
		chromeLayoutSlice,
		chromeThemeSlice,
		workspaceSlice,
		settingsSlice,
		colorMode,
		setColorMode,
		appearanceSettings,
		setAppearanceSettings,
		effectiveScheme,
	};
}
