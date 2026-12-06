import { useCallback, useEffect, useState } from 'react';
import { useI18n } from './i18n';
import type { AsyncShellAPI } from './vite-env';
import {
	buildCodexApprovalResponse,
	codexApprovalFromEvent,
	summarizeCodexApproval,
	type CodexApprovalVerdict,
	type CodexServerRequest,
} from './codexApproval';
import { ToolApprovalInlineCard } from './ToolApprovalCard';

type Props = {
	shell: AsyncShellAPI | null | undefined;
};

/**
 * Codex app-server approval requests (`item/.../requestApproval`,
 * `execCommandApproval`, `applyPatchApproval`) share the CDS approval card
 * with the in-process `tool_approval_request` flow.
 */
export function CodexApprovalHost({ shell }: Props) {
	const { t } = useI18n();
	const [queue, setQueue] = useState<CodexServerRequest[]>([]);
	const [errorText, setErrorText] = useState<string | null>(null);

	useEffect(() => {
		const subscribe = shell?.subscribeCodexEvent;
		if (!subscribe) return;
		return subscribe((payload) => {
			const request = codexApprovalFromEvent(payload);
			if (!request) return;
			setQueue((prev) => (prev.some((item) => item.id === request.id) ? prev : [...prev, request]));
		});
	}, [shell]);

	const current = queue[0] ?? null;

	const respond = useCallback(
		async (verdict: CodexApprovalVerdict) => {
			if (!shell || !current) return;
			const wire = buildCodexApprovalResponse(current, verdict);
			setErrorText(null);
			try {
				const result = (await shell.invoke(
					'codex:respondServerRequest',
					'error' in wire ? { id: wire.id, error: wire.error } : { id: wire.id, result: wire.result }
				)) as { ok?: boolean; error?: string };
				if (result && result.ok === false) {
					setErrorText(result.error || t('approval.respondFailed'));
					return;
				}
				setQueue((prev) => prev.filter((item) => item.id !== current.id));
			} catch (err) {
				setErrorText(err instanceof Error ? err.message : t('approval.respondFailed'));
			}
		},
		[current, shell, t]
	);

	if (!current) return null;

	const summary = summarizeCodexApproval(current.method, current.params);
	return (
		<div className="cds-approval-overlay">
			<ToolApprovalInlineCard
				payload={{
					approvalId: String(current.id),
					toolName: current.method,
					command: summary.body,
				}}
				title={t(summary.titleKey)}
				allowLabel={t('approval.allowOnce')}
				allowSessionLabel={t('approval.alwaysAllow')}
				denyLabel={t('approval.deny')}
				errorText={errorText}
				onAllow={() => void respond('allow_once')}
				onAllowSession={() => void respond('always_allow')}
				onDeny={() => void respond('deny')}
			/>
		</div>
	);
}
