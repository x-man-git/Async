import type { ReactNode } from 'react';

export type StatusDotKind = 'ready' | 'running' | 'error' | 'clay' | 'pulse';

/**
 * Thin wrappers over the vendor `.status-dot` classes in cds-theme.css.
 * Clay kind uses the 3s breathing animation (`dframe-clay-breathe`).
 */
export function StatusDot({
	kind = 'ready',
	label,
	className = '',
}: {
	kind?: StatusDotKind;
	label?: ReactNode;
	className?: string;
}) {
	return (
		<span className={['cds-status', className].filter(Boolean).join(' ')}>
			<span className="status-dot" data-kind={kind} aria-hidden />
			{label ? <span className="cds-status-label">{label}</span> : null}
		</span>
	);
}

export function ClayBreatheDot({
	label,
	className = '',
}: {
	label?: ReactNode;
	className?: string;
}) {
	return <StatusDot kind="clay" label={label} className={className} />;
}

export function QuietDotsWave({
	label,
	className = '',
}: {
	label?: ReactNode;
	className?: string;
}) {
	return (
		<span className={['cds-quiet-dots', className].filter(Boolean).join(' ')} role="status">
			<span className="cds-quiet-dots-row" aria-hidden>
				<span />
				<span />
				<span />
			</span>
			{label ? <span className="cds-status-label">{label}</span> : null}
		</span>
	);
}
