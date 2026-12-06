import { useCallback } from 'react';
import type { TFunction } from '../i18n';

export type EditActionKind = 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll';

export type UseEditCommandsParams = {
	shell: NonNullable<Window['asyncShell']> | undefined;
	t: TFunction;
	flashComposerAttachErr: (msg: string) => void;
};

export type UseEditCommandsResult = {
	writeClipboardText: (text: string) => Promise<void>;
	readClipboardText: () => Promise<string>;
	runDomEditCommand: (kind: EditActionKind) => Promise<boolean>;
	executeEditAction: (kind: EditActionKind) => Promise<void>;
};

function isEditableDomTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	const tag = target.tagName.toLowerCase();
	return tag === 'input' || tag === 'textarea' || target.isContentEditable;
}

/**
 * 全局编辑命令分发：DOM 输入框，兜底 selection.copy。
 *
 * DOM 路径手动处理 `paste`（execCommand 在 input/textarea 不可靠）。
 * 任何步骤抛错都通过 `flashComposerAttachErr` 反馈给用户。
 */
export function useEditCommands(params: UseEditCommandsParams): UseEditCommandsResult {
	const { shell, t, flashComposerAttachErr } = params;

	const writeClipboardText = useCallback(
		async (text: string) => {
			if (shell) {
				const r = (await shell.invoke('clipboard:writeText', text)) as { ok?: boolean; error?: string };
				if (!r?.ok) {
					throw new Error(r?.error ?? t('explorer.errClipboard'));
				}
				return;
			}
			await navigator.clipboard.writeText(text);
		},
		[shell, t]
	);

	const readClipboardText = useCallback(async () => {
		if (shell) {
			const r = (await shell.invoke('clipboard:readText')) as { ok?: boolean; error?: string; text?: string };
			if (!r?.ok) {
				throw new Error(r?.error ?? t('explorer.errClipboard'));
			}
			return String(r.text ?? '');
		}
		return navigator.clipboard.readText();
	}, [shell, t]);

	const runDomEditCommand = useCallback(
		async (kind: EditActionKind) => {
			const active = document.activeElement;
			if (!(active instanceof HTMLElement) || !isEditableDomTarget(active)) {
				return false;
			}
			active.focus();
			if (kind === 'paste') {
				const text = await readClipboardText();
				if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
					const start = active.selectionStart ?? active.value.length;
					const end = active.selectionEnd ?? start;
					active.setRangeText(text, start, end, 'end');
					active.dispatchEvent(new Event('input', { bubbles: true }));
					return true;
				}
				document.execCommand('insertText', false, text);
				return true;
			}
			return document.execCommand(
				kind === 'selectAll' ? 'selectAll' : kind === 'undo' ? 'undo' : kind === 'redo' ? 'redo' : kind
			);
		},
		[readClipboardText]
	);

	const executeEditAction = useCallback(
		async (kind: EditActionKind) => {
			try {
				if (await runDomEditCommand(kind)) {
					return;
				}
				if (kind === 'copy') {
					const selected = window.getSelection?.()?.toString() ?? '';
					if (selected.trim()) {
						await writeClipboardText(selected);
					}
				}
			} catch (e) {
				flashComposerAttachErr(e instanceof Error ? e.message : String(e));
			}
		},
		[flashComposerAttachErr, runDomEditCommand, writeClipboardText]
	);

	return {
		writeClipboardText,
		readClipboardText,
		runDomEditCommand,
		executeEditAction,
	};
}
