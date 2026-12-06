import { useEffect, useRef } from 'react';
import { CdsButton } from './cds/CdsButton';
import { ClayBreatheDot } from './cds/StatusIndicators';

export type ToolApprovalPayload = {
	approvalId: string;
	toolName: string;
	command?: string;
	path?: string;
};

type Props = {
	payload: ToolApprovalPayload | null;
	onAllow: () => void;
	onDeny: () => void;
	/** Session-scoped allow. Omitted when the caller cannot persist it. */
	onAllowSession?: () => void;
	title: string;
	allowLabel: string;
	denyLabel: string;
	allowSessionLabel?: string;
	errorText?: string | null;
};

export function ToolApprovalInlineCard({
	payload,
	onAllow,
	onDeny,
	onAllowSession,
	title,
	allowLabel,
	denyLabel,
	allowSessionLabel,
	errorText,
}: Props) {
	const rootRef = useRef<HTMLDivElement>(null);
	const denyBtnRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (!payload) {
			return;
		}
		rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		queueMicrotask(() => denyBtnRef.current?.focus());
	}, [payload?.approvalId]);

	useEffect(() => {
		if (!payload) {
			return;
		}
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				onDeny();
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [payload?.approvalId, onDeny]);

	if (!payload) {
		return null;
	}

	const titleId = `ref-tool-approval-title-${payload.approvalId}`;
	const body =
		payload.toolName === 'Bash'
			? (payload.command ?? '')
			: payload.path
				? `${payload.toolName}: ${payload.path}`
				: payload.command
					? payload.command
					: payload.toolName;

	return (
		<div
			ref={rootRef}
			className="ref-tool-approval-inline cds-approval-card"
			role="region"
			aria-labelledby={titleId}
		>
			<div className="ref-tool-approval-inline-inner">
				<div className="cds-approval-card-head">
					<ClayBreatheDot />
					<h2 id={titleId} className="ref-tool-approval-inline-title">
						{title}
					</h2>
				</div>
				<pre className="ref-tool-approval-inline-body">{body}</pre>
				{errorText ? <p className="cds-approval-error">{errorText}</p> : null}
				<div className="ref-tool-approval-inline-actions">
					<CdsButton ref={denyBtnRef} variant="ghost" size="sm" onClick={onDeny}>
						{denyLabel}
					</CdsButton>
					{onAllowSession ? (
						<CdsButton variant="secondary" size="sm" onClick={onAllowSession}>
							{allowSessionLabel ?? allowLabel}
						</CdsButton>
					) : null}
					<CdsButton variant="primary" size="sm" onClick={onAllow}>
						{allowLabel}
					</CdsButton>
				</div>
			</div>
		</div>
	);
}
