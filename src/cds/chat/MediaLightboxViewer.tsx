/**
 * CDS multimodal media lightbox: pan/zoom gallery + video controls.
 */
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type KeyboardEvent as ReactKeyboardEvent,
	type MouseEvent as ReactMouseEvent,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
} from 'react';

export type MediaLightboxItem = {
	id: string | number;
	url: string;
	alt?: string;
	kind?: 'image' | 'video';
};

export type MediaLightboxViewerProps = {
	items: MediaLightboxItem[];
	initialIndex?: number;
	isOpen: boolean;
	onClose: () => void;
	backdrop?: 'blur' | 'dim';
	renderHeader?: (item: MediaLightboxItem, index: number) => ReactNode;
	className?: string;
};

type TransformState = {
	scale: number;
	tx: number;
	ty: number;
	idealTx: number;
	idealTy: number;
	maxTx: number;
	maxTy: number;
};

const MIN_MAX_SCALE = 2;
const DRAG_DEADZONE = 4;
const WHEEL_SENSITIVITY = 0.01;
const SNAP_MIN_SCALE = 1.05;

const INITIAL_TRANSFORM: TransformState = {
	scale: 1,
	tx: 0,
	ty: 0,
	idealTx: 0,
	idealTy: 0,
	maxTx: 0,
	maxTy: 0,
};

function clamp(val: number, max: number): number {
	return Math.min(max, Math.max(-max, val));
}

function calcOverflow(size: number, viewportSize: number): number {
	return Math.max(0, (size - viewportSize) / 2);
}

function calcMaxTranslate(fitSize: number, viewportSize: number, scale: number): number {
	const factor = Math.min(1, Math.max(0, (scale - SNAP_MIN_SCALE) / 0.95));
	return calcOverflow(fitSize * scale, viewportSize) * factor;
}

type FitRects = {
	fitWidth: number;
	fitHeight: number;
	fitCenterX: number;
	fitCenterY: number;
	maxScale: number;
	viewportWidth: number;
	viewportHeight: number;
};

function getFitRects(imgEl: HTMLImageElement, viewportEl: HTMLElement | null): FitRects | null {
	if (!viewportEl) return null;
	const imgRect = imgEl.getBoundingClientRect();
	const vpRect = viewportEl.getBoundingClientRect();
	if (imgRect.width === 0 || imgRect.height === 0) return null;
	const naturalW = imgEl.naturalWidth || imgRect.width;
	return {
		fitWidth: imgRect.width,
		fitHeight: imgRect.height,
		fitCenterX: imgRect.left + imgRect.width / 2,
		fitCenterY: imgRect.top + imgRect.height / 2,
		maxScale: Math.max(naturalW / imgRect.width, MIN_MAX_SCALE),
		viewportWidth: vpRect.width,
		viewportHeight: vpRect.height,
	};
}

function computeAnchorZoom(
	fit: FitRects,
	current: TransformState,
	targetScale: number,
	pointer?: { clientX: number; clientY: number } | null
): TransformState {
	const maxTx = calcMaxTranslate(fit.fitWidth, fit.viewportWidth, targetScale);
	const maxTy = calcMaxTranslate(fit.fitHeight, fit.viewportHeight, targetScale);
	const offsetX = pointer ? pointer.clientX - fit.fitCenterX : 0;
	const offsetY = pointer ? pointer.clientY - fit.fitCenterY : 0;
	const c = targetScale / current.scale;
	const idealTx = offsetX - (offsetX - current.idealTx) * c;
	const idealTy = offsetY - (offsetY - current.idealTy) * c;
	const tx = clamp(idealTx, maxTx);
	const ty = clamp(idealTy, maxTy);
	const prevMaxTx = calcMaxTranslate(fit.fitWidth, fit.viewportWidth, current.scale);
	const prevMaxTy = calcMaxTranslate(fit.fitHeight, fit.viewportHeight, current.scale);
	return {
		scale: targetScale,
		idealTx: maxTx < prevMaxTx ? tx : idealTx,
		idealTy: maxTy < prevMaxTy ? ty : idealTy,
		tx,
		ty,
		maxTx,
		maxTy,
	};
}

function toggleZoomAt(
	imgEl: HTMLImageElement,
	viewportEl: HTMLElement | null,
	pointer?: { clientX: number; clientY: number } | null
): TransformState | null {
	const fit = getFitRects(imgEl, viewportEl);
	if (!fit) return null;
	const zoomed = computeAnchorZoom(fit, INITIAL_TRANSFORM, fit.maxScale, pointer);
	const totalOverX = Math.max(0, (fit.fitWidth * fit.maxScale - fit.viewportWidth) / 2);
	const totalOverY = Math.max(0, (fit.fitHeight * fit.maxScale - fit.viewportHeight) / 2);
	const tx = clamp(zoomed.tx, totalOverX);
	const ty = clamp(zoomed.ty, totalOverY);
	return { ...zoomed, tx, ty, idealTx: tx, idealTy: ty };
}

export function MediaLightboxViewer({
	items,
	initialIndex = 0,
	isOpen,
	onClose,
	backdrop = 'blur',
	renderHeader,
	className = '',
}: MediaLightboxViewerProps) {
	const [currentIndex, setCurrentIndex] = useState(initialIndex);
	const [transform, setTransform] = useState<TransformState | null>(null);
	const viewportRef = useRef<HTMLDivElement>(null);
	const closeBtnRef = useRef<HTMLButtonElement>(null);
	const dragRef = useRef<{
		pointerId: number;
		startX: number;
		startY: number;
		tx: number;
		ty: number;
	} | null>(null);
	const hasMovedRef = useRef(false);
	const prevFocusedElRef = useRef<HTMLElement | null>(null);

	useEffect(() => {
		setCurrentIndex(initialIndex);
		setTransform(null);
	}, [initialIndex, isOpen]);

	useEffect(() => {
		if (isOpen) {
			prevFocusedElRef.current = document.activeElement as HTMLElement | null;
			document.body.style.overflow = 'hidden';
			closeBtnRef.current?.focus();
		} else {
			document.body.style.overflow = '';
			prevFocusedElRef.current?.focus?.({ preventScroll: true });
		}
		return () => {
			document.body.style.overflow = '';
		};
	}, [isOpen]);

	useEffect(() => {
		if (!transform) return;
		const handleResize = () => setTransform(null);
		window.addEventListener('resize', handleResize);
		return () => window.removeEventListener('resize', handleResize);
	}, [transform]);

	const currentItem = items[currentIndex];
	const isFirst = currentIndex === 0;
	const isLast = currentIndex === items.length - 1;
	const isZoomed = transform !== null && transform.scale > 1;

	const handlePrev = useCallback(() => {
		setCurrentIndex((prev) => (prev > 0 ? prev - 1 : prev));
		setTransform(null);
	}, []);

	const handleNext = useCallback(() => {
		setCurrentIndex((prev) => (prev < items.length - 1 ? prev + 1 : prev));
		setTransform(null);
	}, [items.length]);

	const handleKeyDown = useCallback(
		(e: ReactKeyboardEvent) => {
			if (e.key === 'Escape') {
				e.stopPropagation();
				onClose();
			} else if (e.key === 'ArrowLeft') {
				e.preventDefault();
				handlePrev();
			} else if (e.key === 'ArrowRight') {
				e.preventDefault();
				handleNext();
			}
		},
		[handlePrev, handleNext, onClose]
	);

	const handleImageClick = useCallback(
		(e: ReactMouseEvent<HTMLImageElement>) => {
			e.stopPropagation();
			if (hasMovedRef.current) return;
			if (transform) {
				setTransform(null);
			} else {
				setTransform(
					toggleZoomAt(e.currentTarget, viewportRef.current, {
						clientX: e.clientX,
						clientY: e.clientY,
					})
				);
			}
		},
		[transform]
	);

	const handlePointerDown = useCallback(
		(e: ReactPointerEvent<HTMLImageElement>) => {
			if (!transform || e.button !== 0 || dragRef.current) return;
			hasMovedRef.current = false;
			dragRef.current = {
				pointerId: e.pointerId,
				startX: e.clientX,
				startY: e.clientY,
				tx: transform.tx,
				ty: transform.ty,
			};
			e.currentTarget.setPointerCapture(e.pointerId);
		},
		[transform]
	);

	const handlePointerMove = useCallback(
		(e: ReactPointerEvent<HTMLImageElement>) => {
			const drag = dragRef.current;
			if (!drag || !transform || drag.pointerId !== e.pointerId) return;
			const dx = e.clientX - drag.startX;
			const dy = e.clientY - drag.startY;
			if (!hasMovedRef.current && Math.hypot(dx, dy) < DRAG_DEADZONE) return;
			hasMovedRef.current = true;
			const newTx = clamp(drag.tx + dx, transform.maxTx);
			const newTy = clamp(drag.ty + dy, transform.maxTy);
			drag.tx = newTx;
			drag.ty = newTy;
			e.currentTarget.style.transform = `translate(${newTx}px, ${newTy}px) scale(${transform.scale})`;
		},
		[transform]
	);

	const handlePointerUp = useCallback((e: ReactPointerEvent<HTMLImageElement>) => {
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== e.pointerId) return;
		dragRef.current = null;
		if (hasMovedRef.current) {
			setTransform((prev) =>
				prev ? { ...prev, tx: drag.tx, ty: drag.ty, idealTx: drag.tx, idealTy: drag.ty } : null
			);
			setTimeout(() => {
				hasMovedRef.current = false;
			}, 0);
		}
	}, []);

	const handleWheel = useCallback(
		(e: WheelEvent) => {
			const activeImg = viewportRef.current?.querySelector(
				'[data-active-slide="true"] img'
			) as HTMLImageElement | null;
			if (!activeImg) return;
			if (e.ctrlKey) {
				e.preventDefault();
				const fit = getFitRects(activeImg, viewportRef.current);
				if (!fit) return;
				const currentT = transform || INITIAL_TRANSFORM;
				const zoomDelta = Math.exp(-e.deltaY * WHEEL_SENSITIVITY);
				const newScale = Math.min(Math.max(currentT.scale * zoomDelta, 1), fit.maxScale);
				if (newScale <= SNAP_MIN_SCALE) {
					setTransform(null);
				} else {
					setTransform(
						computeAnchorZoom(fit, currentT, newScale, {
							clientX: e.clientX,
							clientY: e.clientY,
						})
					);
				}
			} else if (transform && transform.scale > 1) {
				e.preventDefault();
				setTransform((prev) => {
					if (!prev) return prev;
					return {
						...prev,
						tx: clamp(prev.tx - e.deltaX, prev.maxTx),
						ty: clamp(prev.ty - e.deltaY, prev.maxTy),
						idealTx: clamp(prev.tx - e.deltaX, prev.maxTx),
						idealTy: clamp(prev.ty - e.deltaY, prev.maxTy),
					};
				});
			}
		},
		[transform]
	);

	useEffect(() => {
		const vp = viewportRef.current;
		if (!vp || !isOpen) return;
		vp.addEventListener('wheel', handleWheel, { passive: false });
		return () => vp.removeEventListener('wheel', handleWheel);
	}, [isOpen, handleWheel]);

	if (!isOpen || !currentItem) return null;

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label="Media Preview"
			tabIndex={-1}
			onKeyDown={handleKeyDown}
			className={`cds-media-lightbox ${backdrop === 'blur' ? 'cds-media-lightbox--blur' : 'cds-media-lightbox--dim'} ${className}`.trim()}
		>
			<div className="cds-media-lightbox-header">
				<div className="cds-media-lightbox-header-start">{renderHeader?.(currentItem, currentIndex)}</div>
				<div className="cds-media-lightbox-header-end">
					{isZoomed ? (
						<span className="cds-media-lightbox-zoom-label font-mono tabular-nums">
							{Math.round(transform!.scale * 100)}%
						</span>
					) : null}
					<button
						ref={closeBtnRef}
						type="button"
						onClick={onClose}
						className="cds-media-lightbox-close"
						aria-label="Close lightbox"
					>
						✕
					</button>
				</div>
			</div>

			<div
				ref={viewportRef}
				className="cds-media-lightbox-viewport"
				onClick={() => {
					if (isZoomed) setTransform(null);
					else onClose();
				}}
			>
				<div
					className="cds-media-lightbox-track"
					style={{
						/* Center active 75cqw slide: (100−75)/2 = 12.5cqw inset; step = 75cqw + 32px gap */
						transform: `translateX(calc(12.5cqw - ${currentIndex} * (75cqw + 32px)))`,
					}}
				>
					{items.map((item, idx) => {
						const isActive = idx === currentIndex;
						const shouldRender = Math.abs(idx - currentIndex) <= 2;
						const slideTransform = isActive && transform ? transform : null;
						return (
							<div
								key={item.id}
								data-active-slide={isActive ? 'true' : undefined}
								className="cds-media-lightbox-slide"
								onClick={(e) => {
									if (!isActive) {
										e.stopPropagation();
										setCurrentIndex(idx);
										setTransform(null);
									}
								}}
							>
								{shouldRender ? (
									item.kind === 'video' ? (
										<video
											src={item.url}
											controls
											autoPlay={isActive}
											className="cds-media-lightbox-video"
											onClick={(e) => e.stopPropagation()}
										/>
									) : (
										<img
											src={item.url}
											alt={item.alt || 'Attached image'}
											onClick={isActive ? handleImageClick : undefined}
											onPointerDown={isActive && isZoomed ? handlePointerDown : undefined}
											onPointerMove={isActive && isZoomed ? handlePointerMove : undefined}
											onPointerUp={isActive && isZoomed ? handlePointerUp : undefined}
											onPointerCancel={isActive && isZoomed ? handlePointerUp : undefined}
											style={{
												transform: slideTransform
													? `translate(${slideTransform.tx}px, ${slideTransform.ty}px) scale(${slideTransform.scale})`
													: undefined,
												cursor: isActive ? (isZoomed ? 'grab' : 'zoom-in') : 'pointer',
											}}
											className={`cds-media-lightbox-img ${isActive ? 'is-active' : ''}`}
											draggable={false}
										/>
									)
								) : (
									<div className="cds-media-lightbox-spinner" aria-hidden />
								)}
							</div>
						);
					})}
				</div>
			</div>

			{items.length > 1 ? (
				<div className="cds-media-lightbox-footer" onClick={(e) => e.stopPropagation()}>
					<div className="cds-media-lightbox-pager">
						<button
							type="button"
							disabled={isFirst}
							onClick={handlePrev}
							aria-label="Previous"
							className="cds-media-lightbox-nav"
						>
							‹
						</button>
						<span className="font-mono tabular-nums">
							{currentIndex + 1} / {items.length}
						</span>
						<button
							type="button"
							disabled={isLast}
							onClick={handleNext}
							aria-label="Next"
							className="cds-media-lightbox-nav"
						>
							›
						</button>
					</div>
				</div>
			) : null}
		</div>
	);
}
