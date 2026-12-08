/**
 * CDS MessageActions toolbar (copy + optional edit).
 * Assistant: Copy only — no like/dislike / thumbs.
 * User: Copy + Edit when `onEdit` is provided.
 * Opacity is driven by parent group-hover / focus-within CSS.
 */
import { memo, useCallback, useState } from 'react';
import { useI18n } from '../../i18n';

export type MessageActionsProps = {
	text: string;
	ariaLabel?: string;
	className?: string;
	/** Always visible (e.g. while streaming the last assistant turn). */
	forceVisible?: boolean;
	onEdit?: () => void;
	editDisabled?: boolean;
	editTitle?: string;
};

const COPY_DECAY_MS = 2000;

export const MessageActions = memo(function MessageActions({
	text,
	ariaLabel,
	className = '',
	forceVisible = false,
	onEdit,
	editDisabled = false,
	editTitle,
}: MessageActionsProps) {
	const { t } = useI18n();
	const [copied, setCopied] = useState(false);

	const handleCopy = useCallback(() => {
		if (!text.trim()) {
			return;
		}
		void navigator.clipboard.writeText(text).then(() => {
			setCopied(true);
			window.setTimeout(() => setCopied(false), COPY_DECAY_MS);
		});
	}, [text]);

	const copiedLabelRaw = t('app.help.aboutCopied');
	const copiedLabel = copiedLabelRaw === 'app.help.aboutCopied' ? 'Copied' : copiedLabelRaw;

	return (
		<div
			data-cds="MessageActions"
			role="toolbar"
			aria-label={ariaLabel ?? 'Message actions'}
			className={`cds-message-actions${forceVisible ? ' is-force-visible' : ''}${
				className ? ` ${className}` : ''
			}`}
		>
			<button type="button" className="cds-message-action" onClick={handleCopy} title="Copy">
				{copied ? `✓ ${copiedLabel}` : 'Copy'}
			</button>
			{onEdit ? (
				<button
					type="button"
					className="cds-message-action"
					onClick={onEdit}
					disabled={editDisabled}
					title={editTitle ?? 'Edit'}
				>
					Edit
				</button>
			) : null}
		</div>
	);
});
