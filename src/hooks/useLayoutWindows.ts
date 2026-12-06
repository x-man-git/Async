import { useCallback, type RefObject } from 'react';
import {
	syncDesktopShellLayoutMode,
	writeStoredShellLayoutMode,
} from '../app/shellLayoutStorage';

export type UseLayoutWindowsParams = {
	shell: NonNullable<Window['asyncShell']> | undefined;
	shellLayoutStorageKey: string;
	composerRichBottomRef: RefObject<HTMLDivElement | null>;
	composerRichHeroRef: RefObject<HTMLDivElement | null>;
	refreshLayoutWindowAvailability: () => Promise<void> | void;
};

export type UseLayoutWindowsResult = {
	/** Kept for call-site compatibility; always focuses the agent composer. */
	handleReturnToAgentLayout: () => void;
	/** No-op: editor IDE layout has been removed. */
	handleEnterEditorLayout: () => void;
	handleOpenAgentLayoutWindow: () => Promise<void>;
	/** Alias of agent window open — editor surface is collapsed to agent. */
	handleOpenEditorLayoutWindow: () => Promise<void>;
};

/**
 * Agent-only window helpers. Former editor-layout switches are no-ops / redirects.
 */
export function useLayoutWindows(params: UseLayoutWindowsParams): UseLayoutWindowsResult {
	const {
		shell,
		shellLayoutStorageKey,
		composerRichBottomRef,
		composerRichHeroRef,
		refreshLayoutWindowAvailability,
	} = params;

	const focusComposer = useCallback(() => {
		queueMicrotask(() => {
			if (composerRichBottomRef.current) {
				composerRichBottomRef.current.focus();
			} else {
				composerRichHeroRef.current?.focus();
			}
		});
	}, [composerRichBottomRef, composerRichHeroRef]);

	const handleReturnToAgentLayout = useCallback(() => {
		writeStoredShellLayoutMode('agent', shellLayoutStorageKey);
		syncDesktopShellLayoutMode(shell, 'agent');
		focusComposer();
	}, [shell, shellLayoutStorageKey, focusComposer]);

	const handleEnterEditorLayout = useCallback(() => {
		// Editor IDE mode removed — stay on agent workspace.
		handleReturnToAgentLayout();
	}, [handleReturnToAgentLayout]);

	const handleOpenAgentLayoutWindow = useCallback(async () => {
		if (!shell) {
			handleReturnToAgentLayout();
			return;
		}
		try {
			await shell.invoke('app:openOrFocusWindowSurface', 'agent');
			await refreshLayoutWindowAvailability();
		} catch {
			/* ignore */
		}
	}, [handleReturnToAgentLayout, refreshLayoutWindowAvailability, shell]);

	const handleOpenEditorLayoutWindow = useCallback(async () => {
		// Redirect former editor layout window requests to the agent surface.
		await handleOpenAgentLayoutWindow();
	}, [handleOpenAgentLayoutWindow]);

	return {
		handleReturnToAgentLayout,
		handleEnterEditorLayout,
		handleOpenAgentLayoutWindow,
		handleOpenEditorLayoutWindow,
	};
}
