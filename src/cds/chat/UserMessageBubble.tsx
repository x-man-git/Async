/**
 * CDS UserMessage interactions: 300px collapse mask + Show more/less,
 * MessageActions (Copy 2s + Edit) outside the bubble (not nested in a button).
 */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MessageActions } from './MessageActions';

export const USER_MESSAGE_COLLAPSE_THRESHOLD_PX = 300;

export type UserMessageBubbleProps = {
	children: ReactNode;
	/** CDS attachments rendered above the text bubble */
	attachments?: ReactNode;
	copyText: string;
	editDisabled?: boolean;
	editTitle?: string;
	onEdit?: () => void;
	/** CDS puts a clock under the user bubble (e.g. "10:01"). */
	timeLabel?: string | null;
	collapseThreshold?: number;
	className?: string;
};

export const UserMessageBubble = memo(function UserMessageBubble({
	children,
	attachments = null,
	copyText,
	editDisabled = false,
	editTitle,
	onEdit,
	timeLabel = null,
	collapseThreshold = USER_MESSAGE_COLLAPSE_THRESHOLD_PX,
	className = '',
}: UserMessageBubbleProps) {
	const contentRef = useRef<HTMLDivElement>(null);
	const [isOverflowing, setIsOverflowing] = useState(false);
	const [isExpanded, setIsExpanded] = useState(false);

	useEffect(() => {
		const el = contentRef.current;
		if (!el) {
			return;
		}
		const measure = () => {
			setIsOverflowing(el.scrollHeight > collapseThreshold);
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	}, [children, collapseThreshold, copyText]);

	const collapsed = isOverflowing && !isExpanded;

	const bodyStyle = useMemo(
		() =>
			collapsed
				? ({
						maxHeight: `${collapseThreshold}px`,
						maskImage: 'linear-gradient(to bottom, black calc(100% - 3rem), transparent)',
						WebkitMaskImage:
							'linear-gradient(to bottom, black calc(100% - 3rem), transparent)',
					} as const)
				: undefined,
		[collapsed, collapseThreshold]
	);

	return (
		<div
			data-cds="UserMessage"
			className={`cds-user-message-row group/message-row${className ? ` ${className}` : ''}`}
		>
			{attachments}
			{children ? (
				<div className="ref-msg-user cds-user-bubble">
					<div
						ref={contentRef}
						className={`cds-user-bubble-body${collapsed ? ' is-collapsed' : ''}`}
						style={bodyStyle}
					>
						{children}
					</div>
					{isOverflowing ? (
						<button
							type="button"
							className="cds-user-show-more"
							onClick={() => setIsExpanded((v) => !v)}
						>
							{isExpanded ? 'Show less' : 'Show more'}
						</button>
					) : null}
				</div>
			) : null}
			<div className="cds-user-message-meta">
				{timeLabel ? (
					<span className="cds-user-message-time tabular-nums">{timeLabel}</span>
				) : null}
				<MessageActions
					text={copyText}
					ariaLabel="User message actions"
					onEdit={onEdit}
					editDisabled={editDisabled}
					editTitle={editTitle}
				/>
			</div>
		</div>
	);
});
