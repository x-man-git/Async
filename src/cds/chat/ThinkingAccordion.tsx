/**
 * CDS ThinkingAccordion for Async.
 * Live: clay 3-dot `.timeline-quiet-dots` (1.9s). Done: “Thought for Xs”.
 * CSS Grid 0fr↔1fr expand; left clay hairline on thought body.
 * While live, expansion is locked open (mutex) to avoid viewport jumps.
 * Copy as quote mirrors open-claude-ui ThinkingAccordion.
 */
import { memo, useCallback, useState, type MouseEvent, type ReactNode } from 'react';
import { useI18n } from '../../i18n';

export type ThinkingAccordionProps = {
	thoughtText?: string;
	isThinkingLive: boolean;
	elapsedSeconds?: number;
	/** Optional rich body (markdown) instead of plain thoughtText */
	children?: ReactNode;
	/** Compact row for preflight shell (no outer card chrome) */
	variant?: 'card' | 'inline';
	className?: string;
	/** When true and not live, start collapsed (e.g. following tool work) */
	defaultCollapsed?: boolean;
	/** Force collapsed when following tool-like work unless user toggled */
	preferCollapsed?: boolean;
	onCopyQuote?: (text: string) => void;
};

const COPY_DECAY_MS = 2000;

export const ThinkingAccordion = memo(function ThinkingAccordion({
	thoughtText = '',
	isThinkingLive,
	elapsedSeconds = 0,
	children,
	variant = 'card',
	className = '',
	defaultCollapsed = false,
	preferCollapsed = false,
	onCopyQuote,
}: ThinkingAccordionProps) {
	const { t } = useI18n();
	const [userExpanded, setUserExpanded] = useState(!defaultCollapsed && !preferCollapsed);
	const [userToggled, setUserToggled] = useState(false);
	const [didCopy, setDidCopy] = useState(false);

	const hasBody = Boolean(children) || thoughtText.trim().length > 0;

	if (!hasBody && !isThinkingLive) {
		return null;
	}

	const preferClosed = preferCollapsed && !userToggled;
	const isOpen = isThinkingLive || (!preferClosed && userExpanded);

	const handleToggle = useCallback(() => {
		if (isThinkingLive) {
			return;
		}
		setUserToggled(true);
		setUserExpanded((prev) => !prev);
	}, [isThinkingLive]);

	const handleCopyQuote = useCallback(
		(e: MouseEvent) => {
			e.stopPropagation();
			const raw = thoughtText.trim();
			if (!raw) {
				return;
			}
			const quoted = `> ${raw.split('\n').join('\n> ')}`;
			void navigator.clipboard.writeText(quoted).then(() => {
				setDidCopy(true);
				onCopyQuote?.(raw);
				window.setTimeout(() => setDidCopy(false), COPY_DECAY_MS);
			});
		},
		[thoughtText, onCopyQuote]
	);

	const sec = Math.max(0, elapsedSeconds);
	const secLabel = sec < 10 ? sec.toFixed(1) : String(Math.round(sec));
	const thinkingLabel = t('thought.thinking');
	const headline = isThinkingLive
		? thinkingLabel.includes('…') || thinkingLabel.includes('...')
			? thinkingLabel
			: `${thinkingLabel.replace(/\.*$/, '')}…`
		: t('thought.for', { sec: secLabel });

	return (
		<div
			data-cds="ThinkingAccordion"
			data-live={isThinkingLive ? 'true' : 'false'}
			data-variant={variant}
			className={`cds-thinking${variant === 'inline' ? ' cds-thinking--inline' : ''}${
				isThinkingLive ? ' is-live' : ' is-done'
			}${className ? ` ${className}` : ''}`}
		>
			<div className="cds-thinking-head">
				<button
					type="button"
					className="cds-thinking-toggle"
					disabled={isThinkingLive}
					aria-expanded={isOpen}
					onClick={handleToggle}
				>
					{isThinkingLive ? (
						<span className="timeline-quiet-dots" aria-hidden>
							<span />
							<span />
							<span />
						</span>
					) : (
						<span className="cds-thinking-dot" aria-hidden />
					)}
					<span className="cds-thinking-label">{headline}</span>
					{!isThinkingLive ? (
						<span
							className={`cds-thinking-chevron${isOpen ? ' is-open' : ''}`}
							aria-hidden
						>
							▾
						</span>
					) : null}
				</button>
				{thoughtText.trim() ? (
					<button
						type="button"
						className="cds-thinking-copy-quote"
						onClick={handleCopyQuote}
						title="Copy as quote"
					>
						{didCopy ? '✓ Copied' : 'Copy as quote'}
					</button>
				) : null}
			</div>

			<div
				className="cds-thinking-grid"
				style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
			>
				<div className="cds-thinking-grid-inner">
					<div className="cds-thinking-body">
						{children ?? (
							<pre className="cds-thinking-plain">{thoughtText}</pre>
						)}
					</div>
				</div>
			</div>
		</div>
	);
});
