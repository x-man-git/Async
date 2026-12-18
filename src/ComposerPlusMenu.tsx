import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computeClampedPopoverLayout, POPOVER_VIEW_MARGIN, type ClampedPopoverLayout } from './anchorPopoverLayout';
import { useI18n } from './i18n';
import type { McpServerStatus } from './mcpTypes';

/** Product is agent-only; legacy plan/ask/debug/team values coerce to agent. */
export type ComposerMode = 'agent';

export type ComposerPlusSkillItem = {
	id: string;
	name: string;
	slug: string;
	description: string;
};

export type ComposerPlusMcpItem = {
	id: string;
	name: string;
	enabled: boolean;
	transport: string;
	status: McpServerStatus['status'];
	error?: string;
	toolsCount: number;
};

/** First-frame estimate for the single Image row. */
const plusMenuEstHeight = () => 48 + 40;

/** 主栏无纵向滚动时 scrollHeight 常等于 clientHeight，不能反映真实内容高度 */
function measurePlusMainContentHeight(mainRoot: HTMLElement): number {
	if (mainRoot.scrollHeight > mainRoot.clientHeight + 2) {
		return mainRoot.scrollHeight;
	}
	const cs = getComputedStyle(mainRoot);
	const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
	let body = 0;
	for (const c of Array.from(mainRoot.children)) {
		if (!(c instanceof HTMLElement)) {
			continue;
		}
		const ccs = getComputedStyle(c);
		body +=
			c.offsetHeight + parseFloat(ccs.marginTop) + parseFloat(ccs.marginBottom);
	}
	return Math.ceil(padY + body);
}

function IconImage({ className }: { className?: string }) {
	return (
		<svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
			<rect x="3" y="5" width="18" height="14" rx="2" />
			<circle cx="8.5" cy="10" r="1.5" fill="currentColor" stroke="none" />
			<path d="M21 17l-5-5-4 4-2-2-4 4" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

type Props = {
	open: boolean;
	onClose: () => void;
	anchorRef: React.RefObject<HTMLElement | null>;
	onPickImages?: () => Promise<void> | void;
};

/**
 * Composer “+ Add content” menu — Images & Media.
 * Skills are invoked via `/` or `./`; MCP lives under Settings → Tools & MCPs.
 */
export function ComposerPlusMenu({ open, onClose, anchorRef, onPickImages }: Props) {
	const { t } = useI18n();
	const plusMainRef = useRef<HTMLDivElement>(null);
	const [pickingImages, setPickingImages] = useState(false);
	const [rendered, setRendered] = useState(open);
	const [mainLayout, setMainLayout] = useState<ClampedPopoverLayout>({
		placement: 'below',
		left: 0,
		width: 280,
		top: 120,
		maxHeightPx: 380,
		minHeightPx: 160,
	});

	const runLayout = useCallback(() => {
		const el = anchorRef.current;
		if (!el) {
			return;
		}
		const r = el.getBoundingClientRect();
		/* 与 getBoundingClientRect 同一套布局视口坐标；避免 visualViewport 与 document.body.style.zoom 组合时和 r 不一致 */
		const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
		const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
		const w = Math.min(300, Math.max(260, vw - 2 * POPOVER_VIEW_MARGIN));
		const est = plusMenuEstHeight();
		const mainEl = plusMainRef.current;
		let mainNatural = est;
		if (mainEl && mainEl.scrollHeight > 48) {
			mainNatural = measurePlusMainContentHeight(mainEl);
		}
		if (mainNatural < 80) {
			mainNatural = est;
		}
		setMainLayout(
			computeClampedPopoverLayout(r, {
				viewportWidth: vw,
				viewportHeight: vh,
				menuWidth: w,
				contentHeight: mainNatural,
				preferAboveNearViewportBottom: true,
			})
		);
	}, [anchorRef]);

	useLayoutEffect(() => {
		if (!open) {
			return;
		}
		runLayout();
		const id0 = requestAnimationFrame(() => {
			runLayout();
			requestAnimationFrame(() => runLayout());
		});
		const ro =
			typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => runLayout()) : null;
		if (ro) {
			if (plusMainRef.current) {
				ro.observe(plusMainRef.current);
			}
		}
		const onWin = () => runLayout();
		window.addEventListener('resize', onWin);
		window.addEventListener('scroll', onWin, true);
		const vv = window.visualViewport;
		vv?.addEventListener('resize', onWin);
		vv?.addEventListener('scroll', onWin);
		return () => {
			cancelAnimationFrame(id0);
			ro?.disconnect();
			window.removeEventListener('resize', onWin);
			window.removeEventListener('scroll', onWin, true);
			vv?.removeEventListener('resize', onWin);
			vv?.removeEventListener('scroll', onWin);
		};
	}, [open, runLayout]);

	useEffect(() => {
		if (!open) {
			return;
		}
		const onDoc = (e: MouseEvent) => {
			const target = e.target as Node;
			if (plusMainRef.current?.contains(target) || anchorRef.current?.contains(target)) {
				return;
			}
			onClose();
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				onClose();
			}
		};
		document.addEventListener('mousedown', onDoc);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDoc);
			document.removeEventListener('keydown', onKey);
		};
	}, [open, onClose, anchorRef]);

	useEffect(() => {
		if (open) {
			setRendered(true);
			return;
		}
		if (!rendered) {
			return;
		}
		const id = window.setTimeout(() => setRendered(false), 120);
		return () => window.clearTimeout(id);
	}, [open, rendered]);

	useEffect(() => {
		if (open || rendered) {
			return;
		}
		setPickingImages(false);
	}, [open, rendered]);

	const handlePickImages = useCallback(async () => {
		if (!onPickImages || pickingImages) {
			return;
		}
		setPickingImages(true);
		try {
			await Promise.resolve(onPickImages());
			onClose();
		} finally {
			setPickingImages(false);
		}
	}, [onClose, onPickImages, pickingImages]);

	if (!rendered) {
		return null;
	}

	return createPortal(
		<div
			ref={plusMainRef}
			className={`ref-plus-menu ${mainLayout.placement === 'above' ? 'ref-plus-menu--above' : ''} ${!open ? 'is-closing' : ''}`}
			style={{
				position: 'fixed',
				left: mainLayout.left,
				width: mainLayout.width,
				maxHeight: mainLayout.maxHeightPx,
				overflowY: 'auto',
				...(mainLayout.placement === 'below'
					? { top: mainLayout.top ?? 0 }
					: { bottom: mainLayout.bottom ?? 0 }),
			}}
			role="menu"
			aria-label={t('composer.plusMenuAria')}
		>
			<button
				type="button"
				className="ref-plus-menu-row ref-plus-menu-row--sub"
				role="menuitem"
				onClick={() => void handlePickImages()}
				disabled={pickingImages}
			>
				<span className="ref-plus-menu-ico">
					<IconImage />
				</span>
				<span className="ref-plus-menu-label">{t('composer.plusImage')}</span>
			</button>
		</div>,
		document.body
	);
}
