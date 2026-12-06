/**
 * CDS 7-stop non-linear scroll fade for the message list.
 * Sticky user bubbles fight a top fade mid-scroll; we still fade top/bottom
 * edges, and zero the top fade while a sticky user row is latching the top.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type RefObject } from 'react';

const DEFAULT_FADE_PX = 28;

export type ScrollFadeMaskState = {
	style: CSSProperties;
	onScroll: () => void;
};

export function useScrollFadeMask(
	viewportRef: RefObject<HTMLElement | null>,
	options: { fadeSize?: number; enabled?: boolean } = {}
): ScrollFadeMaskState {
	const fadeSize = options.fadeSize ?? DEFAULT_FADE_PX;
	const enabled = options.enabled !== false;
	const [fadeTop, setFadeTop] = useState(0);
	const [fadeBottom, setFadeBottom] = useState(fadeSize);

	const update = useCallback(() => {
		const el = viewportRef.current;
		if (!el || !enabled) {
			setFadeTop(0);
			setFadeBottom(0);
			return;
		}
		const { scrollTop, scrollHeight, clientHeight } = el;
		const isAtTop = scrollTop <= 2;
		const isAtBottom = scrollTop + clientHeight >= scrollHeight - 2;

		// Sticky user bubbles occupy the top; keep top fade off near top and
		// when a sticky row is actively pinned (data-sticky-active).
		const stickyActive = Boolean(el.querySelector('.ref-msg-row-measure.is-sticky-active, .ref-turn-container.is-sticky-user'));
		setFadeTop(isAtTop || stickyActive ? 0 : fadeSize);
		setFadeBottom(isAtBottom ? 0 : fadeSize);
	}, [viewportRef, fadeSize, enabled]);

	useEffect(() => {
		update();
		const el = viewportRef.current;
		if (!el || !enabled) {
			return;
		}
		const ro = new ResizeObserver(update);
		ro.observe(el);
		return () => ro.disconnect();
	}, [update, viewportRef, enabled]);

	const style = useMemo<CSSProperties>(() => {
		if (!enabled) {
			return {};
		}
		const vGradient = `linear-gradient(to bottom,
		transparent,
		#0000000d calc(var(--cds-scroll-fade-top) * 0.15),
		#00000026 calc(var(--cds-scroll-fade-top) * 0.3),
		#0000004d calc(var(--cds-scroll-fade-top) * 0.45),
		#00000080 calc(var(--cds-scroll-fade-top) * 0.6),
		#000000b3 calc(var(--cds-scroll-fade-top) * 0.75),
		#000000d9 calc(var(--cds-scroll-fade-top) * 0.87),
		#000 var(--cds-scroll-fade-top),
		#000 calc(100% - var(--cds-scroll-fade-bottom)),
		#000000d9 calc(100% - var(--cds-scroll-fade-bottom) * 0.87),
		#000000b3 calc(100% - var(--cds-scroll-fade-bottom) * 0.75),
		#00000080 calc(100% - var(--cds-scroll-fade-bottom) * 0.6),
		#0000004d calc(100% - var(--cds-scroll-fade-bottom) * 0.45),
		#00000026 calc(100% - var(--cds-scroll-fade-bottom) * 0.3),
		#0000000d calc(100% - var(--cds-scroll-fade-bottom) * 0.15),
		transparent)`;
		return {
			maskImage: vGradient,
			WebkitMaskImage: vGradient,
			['--cds-scroll-fade-size' as string]: `${fadeSize}px`,
			['--cds-scroll-fade-top' as string]: `${fadeTop}px`,
			['--cds-scroll-fade-bottom' as string]: `${fadeBottom}px`,
		} as CSSProperties;
	}, [enabled, fadeSize, fadeTop, fadeBottom]);

	return useMemo(() => ({ style, onScroll: update }), [style, update]);
}
