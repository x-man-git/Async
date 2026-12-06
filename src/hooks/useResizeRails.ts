import { useCallback, type Dispatch, type SetStateAction } from 'react';
import {
	clampSidebarLayout,
	defaultQuarterRailWidths,
	syncDesktopSidebarLayout,
} from '../app/shellLayoutStorage';
export type RailWidths = { left: number; right: number };

export type UseResizeRailsParams = {
	shell: NonNullable<Window['asyncShell']> | undefined;
	sidebarLayoutStorageKey: string;
	railWidths: RailWidths;
	setRailWidths: Dispatch<SetStateAction<RailWidths>>;
};

export type UseResizeRailsResult = {
	persistRailWidths: (next: RailWidths) => void;
	beginResizeLeft: (e: React.MouseEvent) => void;
	beginResizeRight: (e: React.MouseEvent) => void;
	resetRailWidths: () => void;
};

/**
 * 侧栏拖拽 resize 与持久化。
 *
 * left/right rail 拖动时实时 setRailWidths，松手时 clamp + 写 localStorage + IPC 同步主进程。
 * resetRailWidths 一键恢复默认四分位宽度。
 */
export function useResizeRails(params: UseResizeRailsParams): UseResizeRailsResult {
	const {
		shell,
		sidebarLayoutStorageKey,
		railWidths,
		setRailWidths,
	} = params;

	const persistRailWidths = useCallback(
		(next: RailWidths) => {
			const c = clampSidebarLayout(next.left, next.right);
			setRailWidths(c);
			try {
				localStorage.setItem(sidebarLayoutStorageKey, JSON.stringify(c));
			} catch {
				/* ignore */
			}
			syncDesktopSidebarLayout(shell ?? undefined, c);
		},
		[shell, sidebarLayoutStorageKey, setRailWidths]
	);

	const beginResizeLeft = useCallback(
		(e: React.MouseEvent) => {
			e.preventDefault();
			const startX = e.clientX;
			const { left, right } = railWidths;
			const onMove = (ev: MouseEvent) => {
				const nl = left + (ev.clientX - startX);
				setRailWidths(clampSidebarLayout(nl, right));
			};
			const onUp = () => {
				document.removeEventListener('mousemove', onMove);
				document.removeEventListener('mouseup', onUp);
				document.body.style.cursor = '';
				document.body.style.userSelect = '';
				setRailWidths((prev) => {
					const c = clampSidebarLayout(prev.left, prev.right);
					try {
						localStorage.setItem(sidebarLayoutStorageKey, JSON.stringify(c));
					} catch {
						/* ignore */
					}
					syncDesktopSidebarLayout(shell ?? undefined, c);
					return c;
				});
			};
			document.body.style.cursor = 'col-resize';
			document.body.style.userSelect = 'none';
			document.addEventListener('mousemove', onMove);
			document.addEventListener('mouseup', onUp);
		},
		[railWidths.left, railWidths.right, shell, sidebarLayoutStorageKey, setRailWidths]
	);

	const beginResizeRight = useCallback(
		(e: React.MouseEvent) => {
			e.preventDefault();
			const startX = e.clientX;
			const { left, right } = railWidths;
			const onMove = (ev: MouseEvent) => {
				const nr = right - (ev.clientX - startX);
				setRailWidths(clampSidebarLayout(left, nr));
			};
			const onUp = () => {
				document.removeEventListener('mousemove', onMove);
				document.removeEventListener('mouseup', onUp);
				document.body.style.cursor = '';
				document.body.style.userSelect = '';
				setRailWidths((prev) => {
					const c = clampSidebarLayout(prev.left, prev.right);
					try {
						localStorage.setItem(sidebarLayoutStorageKey, JSON.stringify(c));
					} catch {
						/* ignore */
					}
					syncDesktopSidebarLayout(shell ?? undefined, c);
					return c;
				});
			};
			document.body.style.cursor = 'col-resize';
			document.body.style.userSelect = 'none';
			document.addEventListener('mousemove', onMove);
			document.addEventListener('mouseup', onUp);
		},
		[railWidths.left, railWidths.right, shell, sidebarLayoutStorageKey, setRailWidths]
	);

	const resetRailWidths = useCallback(() => {
		persistRailWidths(defaultQuarterRailWidths());
	}, [persistRailWidths]);

	return {
		persistRailWidths,
		beginResizeLeft,
		beginResizeRight,
		resetRailWidths,
	};
}
