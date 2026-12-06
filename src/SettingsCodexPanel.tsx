import { useCallback, useEffect, useState } from 'react';
import { CdsButton } from './cds/CdsButton';
import { StatusDot } from './cds/StatusIndicators';
import { useI18n } from './i18n';
import type { AsyncShellAPI } from './vite-env';

export type CodexSettingsSlice = {
	enabled?: boolean;
	model?: string;
	fallbackToLegacy?: boolean;
};

export type CodexStatusSnapshot = {
	running?: boolean;
	initialized?: boolean;
	binary?: string;
	account?: { authMode?: string | null; email?: string | null } | null;
	lastError?: string | null;
	activeThreadId?: string | null;
};

export type CodexCliLoginSnapshot = {
	loggedIn?: boolean;
	method?: 'chatgpt' | 'api' | 'unknown' | null;
	summary?: string;
	authFilePresent?: boolean;
	error?: string;
};

type LoginChallenge = {
	userCode?: string;
	verificationUrl?: string;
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

export function SettingsCodexPanel({ shell }: Props) {
	const { t } = useI18n();
	const [enabled, setEnabled] = useState(true);
	const [status, setStatus] = useState<CodexStatusSnapshot | null>(null);
	const [login, setLogin] = useState<CodexCliLoginSnapshot | null>(null);
	const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
	const [showApiKey, setShowApiKey] = useState(false);
	const [apiKeyDraft, setApiKeyDraft] = useState('');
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
			const [host, cli] = await Promise.all([
				shell.invoke('codex:status') as Promise<CodexStatusSnapshot>,
				shell.invoke('codex:loginStatus') as Promise<{
					ok?: boolean;
					error?: string;
					login?: CodexCliLoginSnapshot;
					status?: CodexStatusSnapshot;
				}>,
			]);
			setStatus(cli.status ?? host);
			if (cli.login) {
				setLogin(cli.login);
			}
			if (cli.ok === false && cli.error) {
				setMessageOk(false);
				setMessage(cli.error);
			}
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
			setEnabled(settings.codex?.enabled !== false);
		}).catch(() => undefined);
		void refreshStatus();
		const unsub = shell.subscribeCodexStatus?.((payload) => {
			if (payload && typeof payload === 'object') {
				setStatus(payload as CodexStatusSnapshot);
			}
		});
		const unsubChallenge = shell.subscribeCodexLoginChallenge?.((payload) => {
			if (!payload || typeof payload !== 'object') return;
			const rec = payload as LoginChallenge;
			setChallenge({
				userCode: typeof rec.userCode === 'string' ? rec.userCode : undefined,
				verificationUrl: typeof rec.verificationUrl === 'string' ? rec.verificationUrl : undefined,
			});
		});
		return () => {
			cancelled = true;
			unsub?.();
			unsubChallenge?.();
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

	const applyLoginResult = (
		result: {
			ok?: boolean;
			error?: string;
			login?: CodexCliLoginSnapshot;
			status?: CodexStatusSnapshot;
			userCode?: string;
			verificationUrl?: string;
		},
		successText: string
	) => {
		if (result.login) setLogin(result.login);
		if (result.status) setStatus(result.status);
		if (result.userCode || result.verificationUrl) {
			setChallenge({ userCode: result.userCode, verificationUrl: result.verificationUrl });
		}
		if (result.ok === false) {
			const cancelled = /cancelled/i.test(result.error ?? '');
			note(false, cancelled ? t('settings.codex.loginCancelled') : result.error || t('settings.codex.loginFailed'));
			return;
		}
		note(true, successText);
	};

	const account = status?.account;
	const accountLabel = account
		? [account.authMode || t('settings.codex.accountUnknown'), account.email || ''].filter(Boolean).join(' · ')
		: t('settings.codex.accountNone');
	const methodLabel =
		login?.method === 'chatgpt'
			? t('settings.codex.loginMethodChatGpt')
			: login?.method === 'api'
				? t('settings.codex.loginMethodApi')
				: login?.loggedIn
					? t('settings.codex.loginMethodUnknown')
					: '';
	const loginLabel = login?.loggedIn
		? [t('settings.codex.loginStatusSignedIn'), methodLabel].filter(Boolean).join(' · ')
		: t('settings.codex.loginStatusSignedOut');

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
				<div className="ref-settings-agent-card-title">{t('settings.codex.statusTitle')}</div>
				<p className="ref-settings-agent-card-desc">{t('settings.codex.credentials')}</p>
				<dl className="ref-settings-codex-status" style={{ marginTop: 10 }}>
					<div>
						<dt>{t('settings.codex.loginStatusTitle')}</dt>
						<dd>
							<span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
								<StatusDot kind={login?.error && !login.loggedIn ? 'error' : login?.loggedIn ? 'clay' : 'ready'} />
								{loginLabel}
							</span>
						</dd>
					</div>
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
					{login?.error && !login.loggedIn ? (
						<div>
							<dt>{t('settings.codex.statusError')}</dt>
							<dd>{login.error}</dd>
						</div>
					) : null}
				</dl>

				<div className="ref-settings-codex-actions">
					<CdsButton
						variant="primary"
						size="sm"
						isLoading={busy === 'chatgpt'}
						onClick={() =>
							void run('chatgpt', async () => {
								setChallenge(null);
								const result = (await shell!.invoke('codex:loginChatGpt')) as {
									ok?: boolean;
									error?: string;
									login?: CodexCliLoginSnapshot;
									status?: CodexStatusSnapshot;
									verificationUrl?: string;
								};
								applyLoginResult(result, t('settings.codex.loginOk'));
							})
						}
					>
						{t('settings.codex.signInChatGpt')}
					</CdsButton>
					<CdsButton
						variant="secondary"
						size="sm"
						isLoading={busy === 'device'}
						onClick={() =>
							void run('device', async () => {
								setChallenge(null);
								const result = (await shell!.invoke('codex:loginDeviceCode')) as {
									ok?: boolean;
									error?: string;
									login?: CodexCliLoginSnapshot;
									status?: CodexStatusSnapshot;
									userCode?: string;
									verificationUrl?: string;
								};
								applyLoginResult(result, t('settings.codex.loginOk'));
							})
						}
					>
						{t('settings.codex.signInDevice')}
					</CdsButton>
					<CdsButton
						variant="secondary"
						size="sm"
						isLoading={busy === 'apiKey'}
						onClick={() => setShowApiKey((current) => !current)}
					>
						{t('settings.codex.signInApiKey')}
					</CdsButton>
					<CdsButton
						variant="ghost"
						size="sm"
						isLoading={busy === 'logout'}
						onClick={() =>
							void run('logout', async () => {
								setChallenge(null);
								setShowApiKey(false);
								setApiKeyDraft('');
								const result = (await shell!.invoke('codex:logout')) as {
									ok?: boolean;
									error?: string;
									login?: CodexCliLoginSnapshot;
									status?: CodexStatusSnapshot;
								};
								applyLoginResult(result, t('settings.codex.logoutOk'));
							})
						}
					>
						{t('settings.codex.logout')}
					</CdsButton>
				</div>

				{showApiKey ? (
					<form
						className="ref-settings-field"
						style={{ marginTop: 14 }}
						onSubmit={(event) => {
							event.preventDefault();
							const key = apiKeyDraft.trim();
							if (!key) return;
							setApiKeyDraft('');
							void run('apiKey', async () => {
								const result = (await shell!.invoke('codex:loginApiKey', key)) as {
									ok?: boolean;
									error?: string;
									login?: CodexCliLoginSnapshot;
									status?: CodexStatusSnapshot;
								};
								if (result.ok !== false) {
									setShowApiKey(false);
								}
								applyLoginResult(result, t('settings.codex.loginOk'));
							});
						}}
					>
						<label>
							<span>{t('settings.codex.apiKeyPrompt')}</span>
							<input
								type="password"
								autoComplete="off"
								spellCheck={false}
								value={apiKeyDraft}
								onChange={(event) => setApiKeyDraft(event.target.value)}
							/>
						</label>
						<p className="ref-settings-field-hint">{t('settings.codex.apiKeyHint')}</p>
						<div className="ref-settings-codex-actions">
							<CdsButton variant="primary" size="sm" type="submit" isLoading={busy === 'apiKey'} disabled={!apiKeyDraft.trim()}>
								{t('settings.codex.apiKeySubmit')}
							</CdsButton>
						</div>
					</form>
				) : null}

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
					{busy === 'chatgpt' || busy === 'device' || busy === 'apiKey' ? (
						<CdsButton variant="ghost" size="sm" onClick={() => void shell?.invoke('codex:loginCancel')}>
							{t('settings.codex.cancelLogin')}
						</CdsButton>
					) : null}
				</div>

				{challenge?.userCode || challenge?.verificationUrl ? (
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
						{challenge.verificationUrl ? (
							<div className="ref-settings-codex-actions">
								<CdsButton variant="secondary" size="sm" onClick={() => void openUrl(challenge.verificationUrl)}>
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
