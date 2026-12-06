import { useCallback, useEffect, useState } from 'react';
import { CdsButton } from './cds/CdsButton';
import { StatusDot } from './cds/StatusIndicators';
import { useI18n } from './i18n';
import type { AsyncShellAPI } from './vite-env';

/** Matches `CodexAuthMethod` in settingsStore: BYOK, ChatGPT browser, or device code. */
export type CodexAuthMethod = 'apikey' | 'chatgpt' | 'chatgptDeviceCode';

export type CodexSettingsSlice = {
	enabled?: boolean;
	authMethod?: CodexAuthMethod;
	apiKey?: string;
};

export type CodexStatusSnapshot = {
	running?: boolean;
	initialized?: boolean;
	binary?: string;
	account?: { authMode?: string | null; email?: string | null } | null;
	lastError?: string | null;
	activeThreadId?: string | null;
};

type LoginChallenge = {
	authUrl?: string;
	userCode?: string;
	verificationUrl?: string;
	loginId?: string;
	type?: string;
};

type Props = {
	shell: AsyncShellAPI | null;
};

function isHttpUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:';
	} catch {
		return false;
	}
}

function normalizeAuthMethod(value: unknown): CodexAuthMethod {
	if (value === 'chatgpt') return 'chatgpt';
	if (value === 'chatgptDeviceCode' || value === 'deviceCode') return 'chatgptDeviceCode';
	return 'apikey';
}

export function SettingsCodexPanel({ shell }: Props) {
	const { t } = useI18n();
	const [enabled, setEnabled] = useState(false);
	const [authMethod, setAuthMethod] = useState<CodexAuthMethod>('apikey');
	const [apiKey, setApiKey] = useState('');
	const [status, setStatus] = useState<CodexStatusSnapshot | null>(null);
	const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [messageOk, setMessageOk] = useState(true);

	const persist = useCallback(
		async (patch: CodexSettingsSlice) => {
			if (!shell) return;
			await shell.invoke('settings:set', { codex: patch });
		},
		[shell]
	);

	const refreshStatus = useCallback(async () => {
		if (!shell) return;
		try {
			const next = (await shell.invoke('codex:status')) as CodexStatusSnapshot;
			setStatus(next);
		} catch (err) {
			setMessageOk(false);
			setMessage(err instanceof Error ? err.message : String(err));
		}
	}, [shell]);

	useEffect(() => {
		if (!shell) return;
		let cancelled = false;
		void shell.invoke('settings:get').then((raw) => {
			if (cancelled) return;
			const settings = raw as { codex?: CodexSettingsSlice };
			setEnabled(settings.codex?.enabled === true);
			setAuthMethod(normalizeAuthMethod(settings.codex?.authMethod));
			setApiKey(typeof settings.codex?.apiKey === 'string' ? settings.codex.apiKey : '');
		}).catch(() => undefined);
		void refreshStatus();
		const unsub = shell.subscribeCodexStatus?.((payload) => {
			if (payload && typeof payload === 'object') {
				setStatus(payload as CodexStatusSnapshot);
			}
		});
		return () => {
			cancelled = true;
			unsub?.();
		};
	}, [refreshStatus, shell]);

	const note = useCallback((ok: boolean, text: string) => {
		setMessageOk(ok);
		setMessage(text);
	}, []);

	const run = useCallback(
		async (label: string, task: () => Promise<void>) => {
			if (!shell || busy) return;
			setBusy(label);
			try {
				await task();
			} catch (err) {
				note(false, err instanceof Error ? err.message : String(err));
			} finally {
				setBusy(null);
				void refreshStatus();
			}
		},
		[busy, note, refreshStatus, shell]
	);

	const openUrl = useCallback(
		async (url: string | undefined) => {
			if (!shell || !url || !isHttpUrl(url)) return;
			await shell.invoke('shell:openExternalUrl', url);
		},
		[shell]
	);

	const onToggle = () => {
		const next = !enabled;
		setEnabled(next);
		void persist({ enabled: next }).catch((err) => {
			setEnabled(!next);
			note(false, err instanceof Error ? err.message : String(err));
		});
	};

	const onAuthMethod = (next: CodexAuthMethod) => {
		setAuthMethod(next);
		setChallenge(null);
		void persist({ authMethod: next }).catch((err) => {
			note(false, err instanceof Error ? err.message : String(err));
		});
	};

	const onApiKeyBlur = () => {
		void persist({ apiKey }).catch((err) => {
			note(false, err instanceof Error ? err.message : String(err));
		});
	};

	const account = status?.account;
	const accountLabel = account
		? [account.authMode || t('settings.codex.accountUnknown'), account.email || ''].filter(Boolean).join(' · ')
		: t('settings.codex.accountNone');

	return (
		<div className="ref-settings-panel">
			<p className="ref-settings-lead">{t('settings.codex.lead')}</p>

			<div className="ref-settings-agent-card">
				<div className="ref-settings-agent-card-row">
					<div>
						<div className="ref-settings-agent-card-title">{t('settings.codex.enabled')}</div>
						<p className="ref-settings-agent-card-desc">{t('settings.codex.enabledDesc')}</p>
					</div>
					<button
						type="button"
						className={`ref-settings-toggle ref-settings-toggle--clay ${enabled ? 'is-on' : ''}`}
						role="switch"
						aria-checked={enabled}
						onClick={onToggle}
					>
						<span className="ref-settings-toggle-knob" />
					</button>
				</div>
			</div>

			<div className="ref-settings-agent-card">
				<div className="ref-settings-agent-card-title">{t('settings.codex.authMethod')}</div>
				<p className="ref-settings-agent-card-desc">{t('settings.codex.authMethodDesc')}</p>
				<fieldset className="ref-settings-codex-radios">
					<legend className="ref-settings-field-hint">{t('settings.codex.authMethod')}</legend>
					{(
						[
							['apikey', 'settings.codex.methodApiKey'],
							['chatgpt', 'settings.codex.methodChatGpt'],
							['chatgptDeviceCode', 'settings.codex.methodDeviceCode'],
						] as const
					).map(([value, labelKey]) => (
						<label key={value} className="ref-settings-codex-radio">
							<input
								type="radio"
								name="codex-auth-method"
								checked={authMethod === value}
								onChange={() => onAuthMethod(value)}
							/>
							<span>{t(labelKey)}</span>
						</label>
					))}
				</fieldset>

				{authMethod === 'apikey' ? (
					<label className="ref-settings-field" style={{ marginTop: 14 }}>
						<span>{t('settings.codex.apiKey')}</span>
						<input
							type="password"
							autoComplete="off"
							spellCheck={false}
							value={apiKey}
							onChange={(event) => setApiKey(event.target.value)}
							onBlur={onApiKeyBlur}
						/>
						<p className="ref-settings-field-hint">{t('settings.codex.apiKeyFallback')}</p>
					</label>
				) : null}
			</div>

			<div className="ref-settings-agent-card">
				<div className="ref-settings-agent-card-title">{t('settings.codex.statusTitle')}</div>
				<dl className="ref-settings-codex-status" style={{ marginTop: 10 }}>
					<div>
						<dt>{t('settings.codex.statusRunning')}</dt>
						<dd>
							<span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
								<StatusDot
									kind={
										status?.lastError ? 'error' : status?.running ? (status.initialized ? 'clay' : 'running') : 'ready'
									}
								/>
								{status?.running
									? status.initialized
										? t('settings.codex.runningReady')
										: t('settings.codex.runningStarting')
									: t('settings.codex.stopped')}
							</span>
						</dd>
					</div>
					<div>
						<dt>{t('settings.codex.statusBinary')}</dt>
						<dd>{status?.binary || '—'}</dd>
					</div>
					<div>
						<dt>{t('settings.codex.statusAccount')}</dt>
						<dd>{accountLabel}</dd>
					</div>
					<div>
						<dt>{t('settings.codex.statusThread')}</dt>
						<dd>{status?.activeThreadId || '—'}</dd>
					</div>
					{status?.lastError ? (
						<div>
							<dt>{t('settings.codex.statusError')}</dt>
							<dd>{status.lastError}</dd>
						</div>
					) : null}
				</dl>

				<div className="ref-settings-codex-actions">
					<CdsButton
						variant="secondary"
						size="sm"
						isLoading={busy === 'ensure'}
						onClick={() =>
							void run('ensure', async () => {
								const result = (await shell!.invoke('codex:ensure')) as {
									ok?: boolean;
									error?: string;
									status?: CodexStatusSnapshot;
								};
								if (result.status) setStatus(result.status);
								if (result.ok === false) {
									note(false, result.error || t('settings.codex.ensureFailed'));
									return;
								}
								note(true, t('settings.codex.ensureOk'));
							})
						}
					>
						{t('settings.codex.ensure')}
					</CdsButton>
					<CdsButton
						variant="primary"
						size="sm"
						isLoading={busy === 'login'}
						onClick={() =>
							void run('login', async () => {
								if (authMethod === 'apikey') {
									await persist({ apiKey, authMethod, enabled });
									const result = (await shell!.invoke('codex:loginApiKey', apiKey.trim() ? apiKey : null)) as {
										ok?: boolean;
										error?: string;
										status?: CodexStatusSnapshot;
									};
									if (result.status) setStatus(result.status);
									if (result.ok === false) {
										note(false, result.error || t('settings.codex.loginFailed'));
										return;
									}
									setChallenge(null);
									note(true, t('settings.codex.loginOk'));
									return;
								}
								const channel = authMethod === 'chatgpt' ? 'codex:loginChatGpt' : 'codex:loginDeviceCode';
								const result = (await shell!.invoke(channel)) as {
									ok?: boolean;
									error?: string;
									status?: CodexStatusSnapshot;
									authUrl?: string;
									userCode?: string;
									verificationUrl?: string;
									loginId?: string;
									type?: string;
								};
								if (result.status) setStatus(result.status);
								if (result.ok === false) {
									note(false, result.error || t('settings.codex.loginFailed'));
									return;
								}
								setChallenge({
									authUrl: result.authUrl,
									userCode: result.userCode,
									verificationUrl: result.verificationUrl,
									loginId: result.loginId,
									type: result.type,
								});
								if (authMethod === 'chatgpt' && result.authUrl) {
									await openUrl(result.authUrl);
								}
								note(true, t('settings.codex.loginStarted'));
							})
						}
					>
						{t('settings.codex.login')}
					</CdsButton>
					<CdsButton
						variant="ghost"
						size="sm"
						isLoading={busy === 'stop'}
						onClick={() =>
							void run('stop', async () => {
								const result = (await shell!.invoke('codex:stop')) as {
									ok?: boolean;
									status?: CodexStatusSnapshot;
								};
								if (result.status) setStatus(result.status);
								note(true, t('settings.codex.stoppedOk'));
							})
						}
					>
						{t('settings.codex.stop')}
					</CdsButton>
				</div>

				{challenge?.userCode || challenge?.verificationUrl || challenge?.authUrl ? (
					<div style={{ marginTop: 14 }}>
						{challenge.userCode ? (
							<p className="ref-settings-agent-card-desc">
								{t('settings.codex.userCode')}{' '}
								<code className="ref-settings-codex-code">{challenge.userCode}</code>
							</p>
						) : null}
						{challenge.verificationUrl ? (
							<p className="ref-settings-field-hint">
								{t('settings.codex.verificationUrl')} {challenge.verificationUrl}
							</p>
						) : null}
						{challenge.authUrl && !challenge.verificationUrl ? (
							<p className="ref-settings-field-hint">
								{t('settings.codex.authUrl')} {challenge.authUrl}
							</p>
						) : null}
						{challenge.verificationUrl || challenge.authUrl ? (
							<div className="ref-settings-codex-actions">
								<CdsButton
									variant="secondary"
									size="sm"
									onClick={() => void openUrl(challenge.verificationUrl || challenge.authUrl)}
								>
									{t('settings.codex.openBrowser')}
								</CdsButton>
							</div>
						) : null}
					</div>
				) : null}

				{message ? (
					<p className="ref-settings-field-hint" style={{ color: messageOk ? undefined : 'var(--cds-fill-danger, #c2410c)' }}>
						{message}
					</p>
				) : null}
			</div>
		</div>
	);
}
