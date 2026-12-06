/**
 * CDS MessageActions toolbar (copy + existing actions).
 */
import { memo, useCallback, useState } from 'react';
import { useI18n } from '../../i18n';

export type MessageActionsProps = {
	text: string;
	ariaLabel?: string;
	className?: string;
};

const COPY_DECAY_MS = 2000;

export const MessageActions = memo(function MessageActions({
	text,
	ariaLabel,
	className = '',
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
			className={`cds-message-actions${className ? ` ${className}` : ''}`}
		>
			<button type="button" className="cds-message-action" onClick={handleCopy} title="Copy">
				{copied ? `✓ ${copiedLabel}` : 'Copy'}
			</button>
		</div>
	);
});
