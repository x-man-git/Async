import { BrowserWindow, type WebContents } from 'electron';
import {
	getSettings,
	resolveUsageStatsDataDir,
} from '../settingsStore.js';
import {
	appendMessage,
	setThreadGeneratedTitle,
	type ChatMessage,
} from '../threadStore.js';
import { parseComposerMode, type ComposerMode } from '../llm/composerMode.js';
import { resolveModelRequest } from '../llm/modelResolve.js';
import { preconnectLlmBaseUrlIfEligible } from '../llm/apiPreconnect.js';
import { scheduleRefreshOpenAiModelCapabilitiesIfStale } from '../llm/modelContext.js';
import { formatLlmSdkError } from '../llm/formatLlmSdkError.js';
import { recordTokenUsageEvent } from '../workspaceUsageStats.js';
import { runCodexChatTurn } from '../codex/runCodexChatTurn.js';
import { flushThreadSnapshots } from '../agent/agentSnapshotStore.js';
import type { ToolApprovalDecisionFn } from '../agent/toolApprovalGate.js';
import { getWorkspaceRootForWebContents } from '../workspace.js';
import { generateThreadTitle } from '../threadTitle.js';

/**
 * Main-process chat runtime: shared abort/snapshot/approval state plus `runChatStream`.
 *
 * Product is agent-only: every composer turn runs through Codex App Server.
 */

export const abortByThread = new Map<string, AbortController>();
export const preflightAbortByThread = new Map<string, AbortController>();
export const agentRevertSnapshotsByThread = new Map<string, Map<string, string | null>>();
const threadTitleGenerationVersion = new Map<string, number>();

/** Tool approval waiters shared with Codex App Server + IPC `agent:toolApprovalRespond`. */
export const toolApprovalWaiters = new Map<string, ToolApprovalDecisionFn>();

export function activeUsageStatsDir(): string | null {
	return resolveUsageStatsDataDir(getSettings());
}

export function recordTurnTokenUsageStats(
	modelSelection: string,
	mode: ComposerMode,
	usage?: { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number }
): void {
	recordTokenUsageEvent(activeUsageStatsDir(), {
		modelId: modelSelection,
		mode,
		input: usage?.inputTokens,
		output: usage?.outputTokens,
		cacheRead: usage?.cacheReadTokens,
		cacheWrite: usage?.cacheWriteTokens,
	});
}

export function persistAssistantStreamError(threadId: string, message: string): void {
	try {
		const lang = getSettings().language;
		const prefix = lang === 'en' ? 'Error: ' : '错误：';
		appendMessage(threadId, { role: 'assistant', content: `${prefix}${message}` });
	} catch (e) {
		console.warn('[chat:stream] persist assistant error failed:', e instanceof Error ? e.message : e);
	}
}

function latestUserMessageText(messages: ChatMessage[]): string {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];
		if (message?.role === 'user' && message.content.trim()) {
			return message.content;
		}
	}
	return '';
}

export function appendSystemBlock(base: string | undefined, block: string): string {
	const trimmed = block.trim();
	if (!trimmed) {
		return base ?? '';
	}
	return base && base.trim() ? `${base}\n\n---\n${trimmed}` : trimmed;
}

export function queueThreadTitleGeneration(params: {
	sender: WebContents;
	threadId: string;
	description: string;
	settings: ReturnType<typeof getSettings>;
	modelSelection: string;
	ruleContext?: string;
}): void {
	const description = String(params.description ?? '').trim();
	if (!description) {
		return;
	}
	const version = (threadTitleGenerationVersion.get(params.threadId) ?? 0) + 1;
	threadTitleGenerationVersion.set(params.threadId, version);
	void generateThreadTitle(
		params.settings,
		params.modelSelection,
		description,
		params.ruleContext ?? ''
	)
		.then((title) => {
			if (!title) {
				return;
			}
			if (threadTitleGenerationVersion.get(params.threadId) !== version) {
				return;
			}
			if (!setThreadGeneratedTitle(params.threadId, title)) {
				return;
			}
			try {
				params.sender.send('async-shell:chat', {
					type: 'thread_title_updated',
					threadId: params.threadId,
					title,
				});
			} catch {
				/* ignore */
			}
		})
		.catch(() => {
			/* ignore */
		})
		.finally(() => {
			if (threadTitleGenerationVersion.get(params.threadId) === version) {
				threadTitleGenerationVersion.delete(params.threadId);
			}
		});
}

/**
 * Main chat pipeline: every turn goes through Codex App Server (agent-only product).
 */
export function runChatStream(
	win: BrowserWindow,
	threadId: string,
	messages: ChatMessage[],
	_mode: ReturnType<typeof parseComposerMode>,
	modelSelection: string,
	_agentSystemAppend?: string,
	streamNonce?: number,
	_extraReadableRoots?: string[]
): void {
	void _mode;
	const send = (obj: unknown) => {
		const o = (typeof obj === 'object' && obj !== null ? obj : {}) as Record<string, unknown>;
		win.webContents.send(
			'async-shell:chat',
			streamNonce !== undefined ? { ...o, streamNonce } : o
		);
	};
	const emitStreamError = (message: string) => {
		console.error('[chat:stream]', threadId, message);
		persistAssistantStreamError(threadId, message);
		send({ threadId, type: 'error', message });
	};
	const prev = abortByThread.get(threadId);
	prev?.abort();
	agentRevertSnapshotsByThread.set(threadId, new Map());
	flushThreadSnapshots(threadId, null);
	const ac = new AbortController();
	abortByThread.set(threadId, ac);

	void (async () => {
		try {
			const settings = getSettings();
			const workspaceRoot = getWorkspaceRootForWebContents(win.webContents);
			const resolved = resolveModelRequest(settings, modelSelection);
			if (!resolved.ok) {
				emitStreamError(resolved.message);
				return;
			}

			preconnectLlmBaseUrlIfEligible({
				paradigm: resolved.paradigm,
				baseURL: resolved.baseURL,
				appProxyUrl: resolved.proxyUrl?.trim() || settings.openAI?.proxyUrl?.trim() || undefined,
			});

			if (resolved.paradigm === 'openai-compatible' && resolved.oauthAuth?.provider !== 'codex') {
				scheduleRefreshOpenAiModelCapabilitiesIfStale({
					baseURL: resolved.baseURL,
					apiKey: resolved.apiKey,
					proxyUrl: resolved.proxyUrl,
					providerIdentity: resolved.providerIdentity,
				});
			}

			if (settings.codex?.enabled === false) {
				emitStreamError(
					'Codex is disabled in Settings. Enable Codex (Settings → Codex) to run chat turns. The built-in agent loop and ask/plan/debug modes have been removed.'
				);
				return;
			}
			try {
				await runCodexChatTurn({
					threadId,
					userText: latestUserMessageText(messages),
					workspaceRoot,
					mode: 'agent',
					modelSelection,
					signal: ac.signal,
					send,
					approvalWaiters: toolApprovalWaiters,
				});
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				emitStreamError(message);
			}
		} catch (e) {
			try {
				emitStreamError(formatLlmSdkError(e));
			} catch {
				/* window may be destroyed */
			}
		} finally {
			abortByThread.delete(threadId);
		}
	})();
}
