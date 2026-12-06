/**
 * Light CDS-style assistant header: product mark + optional model badge + time.
 * Product is Async — never brand as Claude / never ship proprietary logos.
 */
import { memo } from 'react';

export type AssistantMessageHeaderProps = {
	modelName?: string | null;
	timeLabel?: string | null;
	className?: string;
};

export const AssistantMessageHeader = memo(function AssistantMessageHeader({
	modelName,
	timeLabel,
	className = '',
}: AssistantMessageHeaderProps) {
	return (
		<div
			data-cds="AssistantMessageHeader"
			className={`cds-assistant-header${className ? ` ${className}` : ''}`}
		>
			<span className="cds-assistant-header-mark" aria-hidden>
				A
			</span>
			<span className="cds-assistant-header-product">Async</span>
			{modelName ? (
				<span className="cds-assistant-header-model tabular-nums">{modelName}</span>
			) : null}
			{timeLabel ? (
				<>
					<span className="cds-assistant-header-sep" aria-hidden>
						•
					</span>
					<span className="cds-assistant-header-time tabular-nums">{timeLabel}</span>
				</>
			) : null}
		</div>
	);
});
