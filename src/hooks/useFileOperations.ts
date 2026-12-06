import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { TFunction } from '../i18n';

export type AgentConversationFileOpenOptions = {
	diff?: string | null;
	allowReviewActions?: boolean;
};

export type OpenAgentWorkspaceFile = (
	rel: string,
	revealLine?: number,
	revealEndLine?: number,
	options?: AgentConversationFileOpenOptions
) => Promise<void> | void;

export type UseFileOperationsParams = {
	shell: NonNullable<Window['asyncShell']> | undefined;
	t: TFunction;
	workspace: string | null;
	refreshGit: () => void | Promise<unknown>;
	refreshThreads: () => void | Promise<unknown>;
	clearWorkspaceConversationState: () => void;
	setWorkspace: Dispatch<SetStateAction<string | null>>;
	setWorkspacePickerOpen: (open: boolean) => void;
	applyWorkspacePath: (path: string) => Promise<void>;
	/** Opens the agent sidebar file preview (no editor tab bar). */
	openAgentFile: OpenAgentWorkspaceFile;
};

/**
 * Workspace file-menu actions for the agent shell.
 * Open / new file routes into the sidebar preview. Save, revert, and close-editor
 * remain no-ops because the Monaco editor surface is gone.
 */
export function useFileOperations(p: UseFileOperationsParams) {
	const {
		shell,
		t,
		workspace,
		refreshGit,
		refreshThreads,
		clearWorkspaceConversationState,
		setWorkspace,
		setWorkspacePickerOpen,
		applyWorkspacePath,
		openAgentFile,
	} = p;

	const closeWorkspaceFolder = useCallback(async () => {
		if (!shell) {
			setWorkspacePickerOpen(true);
			return;
		}
		await shell.invoke('workspace:closeFolder');
		clearWorkspaceConversationState();
		setWorkspace(null);
		await refreshThreads();
		await refreshGit();
	}, [
		shell,
		clearWorkspaceConversationState,
		refreshThreads,
		refreshGit,
		setWorkspace,
		setWorkspacePickerOpen,
	]);

	const fileMenuNewFile = useCallback(async () => {
		if (!shell || !workspace) {
			return;
		}
		const r = (await shell.invoke('fs:pickSaveFile', {
			defaultName: 'Untitled.txt',
			title: t('app.fileMenu.newFileSaveTitle'),
		})) as { ok?: boolean; relPath?: string };
		if (!r?.ok || !r.relPath) {
			return;
		}
		await shell.invoke('fs:writeFile', r.relPath, '');
		await openAgentFile(r.relPath);
	}, [shell, workspace, t, openAgentFile]);

	const fileMenuOpenFile = useCallback(async () => {
		if (!shell || !workspace) {
			return;
		}
		const r = (await shell.invoke('fs:pickOpenFile')) as { ok?: boolean; relPath?: string };
		if (r?.ok && r.relPath) {
			await openAgentFile(r.relPath);
		}
	}, [shell, workspace, openAgentFile]);

	const fileMenuOpenFolder = useCallback(async () => {
		if (!shell) {
			setWorkspacePickerOpen(true);
			return;
		}
		const r = (await shell.invoke('workspace:pickFolder')) as { ok?: boolean; path?: string };
		if (r?.ok && r.path) {
			await applyWorkspacePath(r.path);
		}
	}, [shell, applyWorkspacePath, setWorkspacePickerOpen]);

	const fileMenuNewWindow = useCallback(async () => {
		if (!shell) {
			return;
		}
		await shell.invoke('app:newWindow');
	}, [shell]);

	const fileMenuQuit = useCallback(async () => {
		if (shell) {
			await shell.invoke('app:quit');
		} else {
			window.close();
		}
	}, [shell]);

	const onSaveFile = useCallback(async () => {}, []);
	const fileMenuSaveAs = useCallback(async () => {}, []);
	const fileMenuRevertFile = useCallback(async () => {}, []);
	const fileMenuCloseEditor = useCallback(() => {}, []);

	return {
		onSaveFile,
		fileMenuNewFile,
		fileMenuOpenFile,
		fileMenuOpenFolder,
		fileMenuSaveAs,
		fileMenuRevertFile,
		fileMenuCloseEditor,
		closeWorkspaceFolder,
		fileMenuNewWindow,
		fileMenuQuit,
	};
}
