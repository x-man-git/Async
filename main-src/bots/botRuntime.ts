import { app } from 'electron';
import * as path from 'node:path';
import type { AgentCustomization, AgentSkill } from '../agentSettingsTypes.js';
import type { BotInboundAttachment, BotStreamChannel } from './platforms/common.js';
import { compressForSend } from '../agent/conversationCompress.js';
import type { BotComposerMode, BotIntegrationConfig } from '../botSettingsTypes.js';
import { getGitContextBlock } from '../gitContext.js';
import { streamChatUnified } from '../llm/llmRouter.js';
import { buildAgentGlobalRuleAppend, prepareUserTurnForChat } from '../llm/agentMessagePrep.js';
import { formatLlmSdkError } from '../llm/formatLlmSdkError.js';
import { resolveModelRequest, resolveThinkingLevelForSelection } from '../llm/modelResolve.js';
import { modeExpandsWorkspaceFileContext } from '../llm/workspaceContextExpand.js';
import { loadMemoryPrompt } from '../memdir/memdir.js';
import { type ShellSettings, getRecentWorkspaces } from '../settingsStore.js';
import { queueExtractMemories } from '../services/extractMemories/extractMemories.js';
import {
	recordSkillUsage,
	updateSkillSuccessRate,
} from '../services/extractSkills/skillSelfImprove.js';
import {
	runDialecticAnalysis,
	buildDialecticContextBlock,
	buildRelationshipContextBlock,
} from '../services/dialectic/dialectic.js';
import {
	appendMessage,
	accumulateTokenUsage,
	createThread,
	getThread,
	saveSummary,
	updateLastAssistant,
	type ChatMessage,
} from '../threadStore.js';
import { ensureWorkspaceFileIndex } from '../workspaceFileIndex.js';
import { WorkspaceLspManager } from '../lsp/workspaceLspManager.js';
import { mergeAgentWithProjectSlice, readWorkspaceAgentProjectSlice } from '../workspaceAgentStore.js';
import { mergeAgentWithPluginRuntime } from '../plugins/pluginRuntimeService.js';
import type { BotTodoListItem } from './platforms/common.js';
import {
	runCodexChatTurn,
	isCodexUnavailableError,
} from '../codex/runCodexChatTurn.js';
import type { AsyncCodexChatEvent } from '../codex/codexChatEvents.js';

export type BotInboundMessage = {
	conversationKey: string;
	text: string;
	senderId?: string;
	senderName?: string;
	attachments?: BotInboundAttachment[];
};

export type BotSessionState = {
	integrationId: string;
	conversationKey: string;
	workspaceRoot: string | null;
	modelId: string;
	/** 用户通过 /model 命令手动切换过模型；此时不应被 integration.defaultModelId 覆盖 */
	modelIdExplicitlySet?: boolean;
	mode: BotComposerMode;
	threadIdsByWorkspace: Record<string, string>;
	leaderMessages: ChatMessage[];
	leaderSummary?: string;
	leaderSummaryCoversCount?: number;
	lastUserId?: string;
	lastUserName?: string;
	browserHostWebContentsId?: number | null;
	pendingQrLogin?: BotPendingQrLoginState;
	/**
	 * 同一会话内缓存的 memory prompt，用于保留 LLM prefix cache。
	 * `undefined` = 尚未加载；`null` = 已加载但无 memory；`string` = 已加载的 memory prompt。
	 * 该字段不持久化到磁盘，session 重启后重新加载。
	 */
	cachedMemoryPrompt?: string | null;
	/**
	 * 本会话中已完成的对话轮次计数，用于 Periodic Nudge。
	 * 该字段不持久化到磁盘。
	 */
	turnCount?: number;
};

export type BotPendingQrLoginState = {
	requestedAt: number;
	hostWebContentsId: number;
	screenshotPath: string;
	tabId?: string;
	pageUrl?: string;
	replyText: string;
};

export type BotAvailableModel = {
	id: string;
	label: string;
	paradigm: 'openai-compatible' | 'anthropic';
};

function appendSystemBlock(base: string | undefined, block: string): string {
	const trimmed = block.trim();
	if (!trimmed) {
		return base ?? '';
	}
	return base && base.trim() ? `${base}\n\n---\n${trimmed}` : trimmed;
}

function normalizeBotSkill(skill: AgentSkill): AgentSkill | null {
	const slug = String(skill.slug ?? '').trim().replace(/^\.\//, '');
	const content = String(skill.content ?? '').trim();
	if (!slug || !content || skill.enabled === false) {
		return null;
	}
	return {
		...skill,
		slug,
		name: String(skill.name ?? '').trim() || slug,
		description: String(skill.description ?? '').trim(),
		content,
		enabled: true,
	};
}

function getEnabledBotSkills(integration: BotIntegrationConfig): AgentSkill[] {
	return (integration.skills ?? [])
		.map((skill) => normalizeBotSkill(skill))
		.filter((skill): skill is AgentSkill => skill != null);
}

function mergeBotSkillsIntoAgent(
	agent: AgentCustomization | undefined,
	integration: BotIntegrationConfig
): AgentCustomization | undefined {
	const botSkills = getEnabledBotSkills(integration);
	if (botSkills.length === 0) {
		return agent;
	}
	const mergedBySlug = new Map<string, AgentSkill>();
	for (const skill of agent?.skills ?? []) {
		const normalized = normalizeBotSkill(skill);
		if (!normalized) {
			continue;
		}
		mergedBySlug.set(normalized.slug.toLowerCase(), normalized);
	}
	for (const skill of botSkills) {
		mergedBySlug.set(skill.slug.toLowerCase(), skill);
	}
	return {
		...(agent ?? {}),
		skills: [...mergedBySlug.values()],
	};
}

function buildBotSkillAppend(settings: ShellSettings, integration: BotIntegrationConfig): string {
	const skills = getEnabledBotSkills(integration);
	if (skills.length === 0) {
		return '';
	}
	const language = settings.language === 'en' ? 'en' : 'zh-CN';
	const intro =
		language === 'en'
			? 'These are bot-exclusive skills. They belong only to this integration. Treat them as built-in playbooks for this bot, and if the user explicitly writes `./slug`, prioritize that matching skill.'
			: '以下是当前 Bot 独占的 Skills，只对这个接入生效。把它们当作这个 Bot 自带的专项工作流；如果用户显式写出 `./slug`，优先执行对应 Skill。';
	return [
		language === 'en' ? '## Bot-exclusive Skills' : '## Bot 专属 Skills',
		intro,
		...skills.map((skill) =>
			[
				`### ${skill.name} (./${skill.slug})`,
				skill.description ? skill.description : '',
				skill.content,
			]
				.filter(Boolean)
				.join('\n\n')
		),
	].join('\n\n');
}

function normalizeWorkspaceRoot(value: string | null | undefined): string | null {
	if (!value || !String(value).trim()) {
		return null;
	}
	try {
		return path.resolve(String(value).trim());
	} catch {
		return null;
	}
}

function normalizeWorkspaceKey(root: string | null | undefined): string {
	return (normalizeWorkspaceRoot(root) ?? '__global__').replace(/\\/g, '/').toLowerCase();
}

const QR_LOGIN_CONFIRM_PATTERNS = [
	/\b(?:logged\s*in|login\s*(?:done|complete|completed|ok)|qr\s*(?:done|complete|completed))\b/i,
	/(已登录|登录完成|登录好了|我已登录|已经登录|扫码完成|扫码好了|我已扫码|已经扫码|扫好了|扫完了)/,
];

const QR_LOGIN_RESEND_PATTERNS = [
	/\b(?:qr|code|resend|send again|show again)\b/i,
	/(二维码|再发|重发|重新发|看不到|发一下|再来一张)/,
];

export function looksLikeQrLoginConfirmation(text: string): boolean {
	const trimmed = String(text ?? '').trim();
	if (!trimmed) {
		return false;
	}
	return QR_LOGIN_CONFIRM_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function looksLikeQrLoginScreenshotResendRequest(text: string): boolean {
	const trimmed = String(text ?? '').trim();
	if (!trimmed) {
		return false;
	}
	return QR_LOGIN_RESEND_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function buildQrLoginResumeUserTurn(
	pending: BotPendingQrLoginState,
	userText: string,
	language: ShellSettings['language']
): string {
	const followup = String(userText ?? '').trim() || (language === 'en' ? 'logged in' : '已登录');
	const lines =
		language === 'en'
			? [
					'[System] QR login was previously paused for manual user confirmation.',
					`Screenshot path: ${pending.screenshotPath}`,
					pending.pageUrl ? `Last page URL: ${pending.pageUrl}` : '',
					'The user has now confirmed the QR login step is complete. Continue from the existing browser session instead of reopening the login page.',
			  ]
			: [
					'[系统] 之前已经因为二维码登录而暂停。',
					`截图路径：${pending.screenshotPath}`,
					pending.pageUrl ? `上次页面 URL：${pending.pageUrl}` : '',
					'用户现在已经确认二维码登录完成。请继续使用现有浏览器会话，不要重新打开登录页。',
			  ];
	return `${lines.filter(Boolean).join('\n')}\n\n[User follow-up]\n${followup}`;
}

function trimBotLeaderMessages(messages: ChatMessage[], maxMessages = 24): ChatMessage[] {
	if (messages.length <= maxMessages) {
		return messages;
	}
	return messages.slice(messages.length - maxMessages);
}

function buildUserTurnContentWithAttachments(inbound: BotInboundMessage): string {
	const attachments = inbound.attachments ?? [];
	const baseText = inbound.text ?? '';
	if (attachments.length === 0) {
		return baseText;
	}
	const descriptions = attachments
		.map((att) => {
			const label = att.kind === 'image' ? 'image' : 'file';
			const name = att.name ? ` (${att.name})` : '';
			return `- ${label}${name}: ${att.localPath}`;
		})
		.join('\n');
	const header = `[User attached ${attachments.length} item(s)]`;
	return `${header}\n${descriptions}\n\n${baseText}`.trim();
}

function workerThreadMapKey(root: string | null | undefined, mode: BotComposerMode): string {
	return `${normalizeWorkspaceKey(root)}::${mode}`;
}

function extractBotTodosFromArgs(args: Record<string, unknown>): BotTodoListItem[] {
	const rawTodos = args.todos;
	if (!Array.isArray(rawTodos)) {
		return [];
	}
	return rawTodos
		.map((todo) => {
			const item = todo && typeof todo === 'object' ? (todo as Record<string, unknown>) : {};
			const statusRaw = String(item.status ?? '').trim();
			const status =
				statusRaw === 'completed' || statusRaw === 'in_progress' || statusRaw === 'pending'
					? statusRaw
					: 'pending';
			return {
				content: String(item.content ?? '').trim(),
				status,
				activeForm: String(item.activeForm ?? '').trim() || undefined,
			} satisfies BotTodoListItem;
		})
		.filter((todo) => todo.content);
}

function collectAvailableWorkspaceRoots(integration: BotIntegrationConfig): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const raw of [integration.defaultWorkspaceRoot, ...(integration.workspaceRoots ?? []), ...getRecentWorkspaces()]) {
		const normalized = normalizeWorkspaceRoot(raw);
		if (!normalized) {
			continue;
		}
		const key = normalizeWorkspaceKey(normalized);
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		out.push(normalized);
	}
	return out;
}

export function getAvailableBotModels(settings: ShellSettings): BotAvailableModel[] {
	const providerById = new Map((settings.models?.providers ?? []).map((item) => [item.id, item]));
	const enabledIds = new Set(settings.models?.enabledIds ?? []);
	const rawEntries = settings.models?.entries ?? [];
	const entries = enabledIds.size > 0 ? rawEntries.filter((item) => enabledIds.has(item.id)) : rawEntries;
	return entries
		.map((entry) => {
			const provider = providerById.get(entry.providerId);
			const paradigm = provider?.paradigm;
			if (paradigm !== 'openai-compatible' && paradigm !== 'anthropic') {
				return null;
			}
			return {
				id: entry.id,
				label: entry.displayName.trim() || entry.requestName || entry.id,
				paradigm,
			} satisfies BotAvailableModel;
		})
		.filter((item): item is BotAvailableModel => item != null);
}

export function createInitialBotSession(
	integration: BotIntegrationConfig,
	settings: ShellSettings,
	conversationKey: string,
	senderId?: string,
	senderName?: string
): BotSessionState {
	const models = getAvailableBotModels(settings);
	const modelId =
		(integration.defaultModelId && models.some((item) => item.id === integration.defaultModelId)
			? integration.defaultModelId
			: null) ??
		(settings.defaultModel && models.some((item) => item.id === settings.defaultModel)
			? settings.defaultModel
			: null) ??
		models[0]?.id ??
		'';
	const workspaces = collectAvailableWorkspaceRoots(integration);
	const defaultWorkspace = normalizeWorkspaceRoot(integration.defaultWorkspaceRoot);
	const workspaceRoot =
		(defaultWorkspace &&
		workspaces.some((item) => normalizeWorkspaceKey(item) === normalizeWorkspaceKey(defaultWorkspace))
			? defaultWorkspace
			: null) ??
		workspaces[0] ??
		null;
	return {
		integrationId: integration.id,
		conversationKey,
		workspaceRoot,
		modelId,
		mode: integration.defaultMode ?? ('agent' as BotComposerMode),
		threadIdsByWorkspace: {},
		leaderMessages: [],
		lastUserId: senderId,
		lastUserName: senderName,
		browserHostWebContentsId: null,
	};
}

type RunBotOrchestratorArgs = {
	settings: ShellSettings;
	integration: BotIntegrationConfig;
	session: BotSessionState;
	inbound: BotInboundMessage;
	workspaceLspManager: WorkspaceLspManager;
	signal: AbortSignal;
	onStreamDelta?: (fullText: string, channel?: BotStreamChannel) => void;
	onToolStatus?: (name: string, state: 'running' | 'completed' | 'error', detail?: string) => void;
	onTodoUpdate?: (todos: BotTodoListItem[]) => void;
	onSendAttachment?: (filePath: string) => Promise<string>;
	onLeaderMessagesPersist?: (session: BotSessionState) => void;
};

/**
 * Slim system-append helper for ask-mode (and documentation): bot skills, integration
 * prompt, global always-rules, dialectic context, and periodic nudge. No Leader tool
 * instructions — agent/plan turns go through Codex instead of a custom tool loop.
 */
export function buildBotOrchestratorPrompt(
	settings: ShellSettings,
	integration: BotIntegrationConfig,
	session: BotSessionState,
	inbound: BotInboundMessage
): string {
	const language = settings.language === 'en' ? 'en' : 'zh-CN';
	const userName = inbound.senderName?.trim() || inbound.senderId?.trim() || 'user';
	const extraPrompt = integration.systemPrompt?.trim();
	const botSkillAppend = buildBotSkillAppend(settings, integration);
	const globalRuleAppend = buildAgentGlobalRuleAppend(settings.agent, language);
	const lines = [
		language === 'en'
			? 'You are the Async bot for this external chat. Answer clearly and helpfully.'
			: '你是 Async 的外部聊天 Bot。请清晰、有帮助地回答用户。',
		language === 'en'
			? `Current bot user: ${userName}`
			: `当前外部用户：${userName}`,
		language === 'en'
			? `Active workspace: ${session.workspaceRoot ?? '(none)'}`
			: `当前工作区：${session.workspaceRoot ?? '（无）'}`,
		language === 'en'
			? `Worker mode: ${session.mode}`
			: `Worker 模式：${session.mode}`,
	];
	if (extraPrompt) {
		lines.push('', '## Integration Prompt', extraPrompt);
	}
	if (botSkillAppend.trim()) {
		lines.push('', botSkillAppend);
	}
	if (globalRuleAppend.trim()) {
		lines.push(
			'',
			language === 'en' ? '## Global Reply Rules' : '## 全局回复规则',
			language === 'en'
				? 'Follow these rules whenever you produce user-visible text, including short confirmations and direct replies.'
				: '只要你输出任何面向用户的文本，包括简短确认和直接回复，也必须遵守以下规则。',
			'',
			globalRuleAppend
		);
	}
	const dialecticBlock = buildDialecticContextBlock({
		workspaceRoot: session.workspaceRoot,
		turnNumber: session.turnCount ?? 0,
	});
	if (dialecticBlock) {
		lines.push('', dialecticBlock);
	}
	const relationshipBlock = buildRelationshipContextBlock(session.conversationKey);
	if (relationshipBlock) {
		lines.push('', relationshipBlock);
	}

	const turnCount = session.turnCount ?? 0;
	if (turnCount > 0 && turnCount % 8 === 0) {
		lines.push(
			'',
			language === 'en'
				? `[System nudge] You have completed ${turnCount} turns with this user. Take a moment to reflect: are there any user preferences, project conventions, or lessons learned from this conversation worth persisting to long-term memory? If so, mention them naturally and they will be automatically extracted.`
				: `[系统提醒] 你已和用户完成了 ${turnCount} 轮对话。请回顾：本轮讨论中是否有值得长期保存的用户偏好、项目约定或经验教训？如果有，请在回复中自然提及，系统会自动提取到持久记忆。`
		);
	}
	return lines.join('\n');
}

function ensureThreadForSession(session: BotSessionState, mode: BotComposerMode, forceNewThread = false): string {
	const key = workerThreadMapKey(session.workspaceRoot, mode);
	const existing = session.threadIdsByWorkspace[key];
	if (!forceNewThread && existing && getThread(existing)) {
		return existing;
	}
	const created = createThread(session.workspaceRoot, { select: false });
	session.threadIdsByWorkspace[key] = created.id;
	return created.id;
}

async function prepareBotUserTurn(params: {
	settings: ShellSettings;
	integration: BotIntegrationConfig;
	session: BotSessionState;
	rawUserText: string;
	signal: AbortSignal;
}): Promise<{
	userText: string;
	agentSystemAppend: string;
	usedSkillSlug?: string;
}> {
	const { settings, integration, session, rawUserText, signal } = params;
	let workspaceFiles: string[] = [];
	if (session.workspaceRoot) {
		try {
			workspaceFiles = await ensureWorkspaceFileIndex(session.workspaceRoot, signal);
		} catch {
			workspaceFiles = [];
		}
	}
	const projectAgent = readWorkspaceAgentProjectSlice(session.workspaceRoot);
	const agentForTurn = mergeBotSkillsIntoAgent(
		mergeAgentWithPluginRuntime(
			mergeAgentWithProjectSlice(settings.agent, projectAgent),
			session.workspaceRoot
		),
		integration
	);
	const uiLanguage = settings.language === 'en' ? 'en' : 'zh-CN';
	const prepared = prepareUserTurnForChat(
		rawUserText,
		agentForTurn,
		session.workspaceRoot,
		workspaceFiles,
		uiLanguage
	);
	return {
		userText: prepared.userText,
		agentSystemAppend: prepared.agentSystemAppend ?? '',
		usedSkillSlug: prepared.usedSkillSlug,
	};
}

function createAutoApproveWaiters(): Map<string, (approved: boolean, acceptForSession?: boolean) => void> {
	// Headless bots have no approval UI. Callers auto-accept via tool_approval_request
	// so Codex turns do not stall waiting for a human.
	return new Map();
}

function mapCodexEventToBotCallbacks(
	event: AsyncCodexChatEvent,
	state: { streamFull: string },
	args: Pick<RunBotOrchestratorArgs, 'onStreamDelta' | 'onToolStatus' | 'onTodoUpdate'>
): void {
	switch (event.type) {
		case 'delta': {
			state.streamFull += event.text;
			args.onStreamDelta?.(state.streamFull, 'worker');
			return;
		}
		case 'tool_call': {
			let parsedArgs: Record<string, unknown> = {};
			try {
				parsedArgs = JSON.parse(event.args || '{}') as Record<string, unknown>;
			} catch {
				parsedArgs = {};
			}
			if (event.name === 'TodoWrite') {
				args.onTodoUpdate?.(extractBotTodosFromArgs(parsedArgs));
			}
			args.onToolStatus?.(event.name, 'running', event.name);
			return;
		}
		case 'tool_progress': {
			args.onToolStatus?.(event.name, 'running', event.detail || event.phase);
			return;
		}
		case 'tool_result': {
			args.onToolStatus?.(event.name, event.success ? 'completed' : 'error');
			return;
		}
		default:
			return;
	}
}

async function runBotAskTurn(params: {
	settings: ShellSettings;
	integration: BotIntegrationConfig;
	session: BotSessionState;
	inbound: BotInboundMessage;
	threadId: string;
	userText: string;
	preparedSystemAppend: string;
	usedSkillSlug?: string;
	signal: AbortSignal;
	onStreamDelta?: RunBotOrchestratorArgs['onStreamDelta'];
}): Promise<string> {
	const { settings, integration, session, inbound, threadId, userText, signal } = params;
	const modelSelection = session.modelId.trim();
	if (!modelSelection) {
		throw new Error('当前没有可用于机器人会话的模型。请先在设置里配置 OpenAI 兼容或 Anthropic 模型。');
	}
	const resolved = resolveModelRequest(settings, modelSelection);
	if (!resolved.ok) {
		throw new Error(resolved.message);
	}

	let finalSystemAppend = appendSystemBlock(
		params.preparedSystemAppend,
		buildBotOrchestratorPrompt(settings, integration, session, inbound)
	);
	if (session.cachedMemoryPrompt === undefined) {
		session.cachedMemoryPrompt = session.workspaceRoot
			? await loadMemoryPrompt(session.workspaceRoot)
			: null;
	}
	if (session.cachedMemoryPrompt) {
		finalSystemAppend = appendSystemBlock(finalSystemAppend, session.cachedMemoryPrompt);
	}
	if (modeExpandsWorkspaceFileContext('ask') && session.workspaceRoot) {
		const gitBlock = await getGitContextBlock(session.workspaceRoot);
		if (gitBlock) {
			finalSystemAppend = appendSystemBlock(finalSystemAppend, gitBlock);
		}
	}

	const updatedThread = appendMessage(threadId, { role: 'user', content: userText });
	const thinkingLevel = resolveThinkingLevelForSelection(settings, modelSelection);
	const thread = getThread(threadId);
	const compressResult = await compressForSend(
		updatedThread.messages,
		settings,
		{
			mode: 'ask',
			signal,
			requestModelId: resolved.requestModelId,
			paradigm: resolved.paradigm,
			requestApiKey: resolved.apiKey,
			requestBaseURL: resolved.baseURL,
			requestProxyUrl: resolved.proxyUrl,
			requestProviderId: resolved.providerId,
			requestProviderIdentity: resolved.providerIdentity,
			requestOAuthAuth: resolved.oauthAuth,
			maxOutputTokens: resolved.maxOutputTokens,
			...(resolved.contextWindowTokens != null ? { contextWindowTokens: resolved.contextWindowTokens } : {}),
			temperatureMode: resolved.temperatureMode,
			...(resolved.temperature != null ? { temperature: resolved.temperature } : {}),
			thinkingLevel,
		},
		thread?.summary,
		thread?.summaryCoversMessageCount
	);
	const sendMessages = compressResult.messages;
	if (compressResult.newSummary && compressResult.newSummaryCoversCount !== undefined) {
		saveSummary(threadId, compressResult.newSummary, compressResult.newSummaryCoversCount);
	}

	let askStreamFull = '';
	return await new Promise<string>((resolve, reject) => {
		void streamChatUnified(
			settings,
			sendMessages,
			{
				mode: 'ask',
				signal,
				requestModelId: resolved.requestModelId,
				paradigm: resolved.paradigm,
				requestApiKey: resolved.apiKey,
				requestBaseURL: resolved.baseURL,
				requestProxyUrl: resolved.proxyUrl,
				requestProviderId: resolved.providerId,
				requestProviderIdentity: resolved.providerIdentity,
				requestOAuthAuth: resolved.oauthAuth,
				maxOutputTokens: resolved.maxOutputTokens,
				temperatureMode: resolved.temperatureMode,
				...(resolved.temperature != null ? { temperature: resolved.temperature } : {}),
				thinkingLevel,
				workspaceRoot: session.workspaceRoot,
				...(finalSystemAppend.trim() ? { agentSystemAppend: finalSystemAppend.trim() } : {}),
			},
			{
				onDelta: (text) => {
					askStreamFull += text;
					params.onStreamDelta?.(askStreamFull, 'worker');
				},
				onThinkingDelta: () => {},
				onDone: (full, usage) => {
					updateLastAssistant(threadId, full);
					accumulateTokenUsage(threadId, usage?.inputTokens, usage?.outputTokens);
					if (params.usedSkillSlug && session.workspaceRoot) {
						void recordSkillUsage(params.usedSkillSlug, session.workspaceRoot);
						void updateSkillSuccessRate(params.usedSkillSlug, session.workspaceRoot, true);
					}
					queueExtractMemories({
						threadId,
						workspaceRoot: session.workspaceRoot,
						settings,
						modelSelection,
						enableSkillExtraction: true,
					});
					const threadForDialectic = getThread(threadId);
					if (threadForDialectic && session.workspaceRoot) {
						void runDialecticAnalysis({
							sessionId: threadId,
							workspaceRoot: session.workspaceRoot,
							messages: threadForDialectic.messages,
							settings,
							modelSelection,
							turnNumber: session.turnCount ?? 0,
						});
					}
					resolve(full);
				},
				onError: (message) => reject(new Error(message)),
			}
		).catch((error) => reject(error instanceof Error ? error : new Error(String(error))));
	});
}

async function runBotCodexTurn(params: {
	settings: ShellSettings;
	session: BotSessionState;
	threadId: string;
	userText: string;
	mode: 'agent' | 'plan';
	usedSkillSlug?: string;
	signal: AbortSignal;
	onStreamDelta?: RunBotOrchestratorArgs['onStreamDelta'];
	onToolStatus?: RunBotOrchestratorArgs['onToolStatus'];
	onTodoUpdate?: RunBotOrchestratorArgs['onTodoUpdate'];
}): Promise<string> {
	const { settings, session, threadId, userText, mode, signal } = params;
	if (settings.codex?.enabled === false) {
		throw new Error(
			'Codex is disabled in Settings. Enable Codex (Settings → Codex) to run agent or plan turns. The built-in agent loop has been removed.'
		);
	}

	appendMessage(threadId, { role: 'user', content: userText });

	const streamState = { streamFull: '' };
	let finalText = '';
	let turnError: string | null = null;
	// Headless bots have no approval UI — auto-accept so Codex does not stall waiting for a human.
	const approvalWaiters = createAutoApproveWaiters();

	try {
		await runCodexChatTurn({
			threadId,
			userText,
			workspaceRoot: session.workspaceRoot,
			mode,
			modelSelection: session.modelId,
			signal,
			approvalWaiters,
			send: (event) => {
				if (event.type === 'tool_approval_request') {
					const waiter = approvalWaiters.get(event.approvalId);
					waiter?.(true, true);
					return;
				}
				if (event.type === 'done') {
					finalText = event.text;
					return;
				}
				if (event.type === 'error') {
					turnError = event.message;
					return;
				}
				mapCodexEventToBotCallbacks(event, streamState, params);
			},
		});
	} catch (err) {
		if (isCodexUnavailableError(err)) {
			throw err;
		}
		throw err instanceof Error ? err : new Error(String(err));
	}

	if (turnError) {
		throw new Error(turnError);
	}

	if (params.usedSkillSlug && session.workspaceRoot) {
		void recordSkillUsage(params.usedSkillSlug, session.workspaceRoot);
		void updateSkillSuccessRate(params.usedSkillSlug, session.workspaceRoot, true);
	}
	if (session.modelId.trim()) {
		queueExtractMemories({
			threadId,
			workspaceRoot: session.workspaceRoot,
			settings,
			modelSelection: session.modelId.trim(),
			enableSkillExtraction: true,
		});
		const threadForDialectic = getThread(threadId);
		if (threadForDialectic && session.workspaceRoot) {
			void runDialecticAnalysis({
				sessionId: threadId,
				workspaceRoot: session.workspaceRoot,
				messages: threadForDialectic.messages,
				settings,
				modelSelection: session.modelId.trim(),
				turnNumber: session.turnCount ?? 0,
			});
		}
	}

	return (finalText || streamState.streamFull).trim();
}

/**
 * One inbound bot turn. Agent/plan modes run through Codex App Server (no legacy
 * Leader tool loop). Ask mode streams via the configured provider model.
 */
export async function runBotOrchestratorTurn(args: RunBotOrchestratorArgs): Promise<string> {
	const { settings, integration, session, inbound, signal } = args;
	session.lastUserId = inbound.senderId;
	session.lastUserName = inbound.senderName;

	const mode = session.mode;
	const rawUserText = buildUserTurnContentWithAttachments(inbound);
	const prepared = await prepareBotUserTurn({
		settings,
		integration,
		session,
		rawUserText,
		signal,
	});
	const threadId = ensureThreadForSession(session, mode);

	const baseLeaderMessages = [
		...session.leaderMessages,
		{ role: 'user', content: prepared.userText } satisfies ChatMessage,
	];

	let full = '';
	try {
		if (mode === 'agent' || mode === 'plan') {
			full = await runBotCodexTurn({
				settings,
				session,
				threadId,
				userText: prepared.userText,
				mode,
				usedSkillSlug: prepared.usedSkillSlug,
				signal,
				onStreamDelta: args.onStreamDelta,
				onToolStatus: args.onToolStatus,
				onTodoUpdate: args.onTodoUpdate,
			});
		} else {
			full = await runBotAskTurn({
				settings,
				integration,
				session,
				inbound,
				threadId,
				userText: prepared.userText,
				preparedSystemAppend: prepared.agentSystemAppend,
				usedSkillSlug: prepared.usedSkillSlug,
				signal,
				onStreamDelta: args.onStreamDelta,
			});
		}
	} catch (error) {
		args.onLeaderMessagesPersist?.(session);
		if (isCodexUnavailableError(error)) {
			throw error;
		}
		throw new Error(formatLlmSdkError(error));
	}

	session.leaderMessages = trimBotLeaderMessages([
		...baseLeaderMessages,
		{ role: 'assistant', content: full.trim() } satisfies ChatMessage,
	]);
	session.turnCount = (session.turnCount ?? 0) + 1;
	args.onLeaderMessagesPersist?.(session);
	return full.trim();
}

export function createBotWorkspaceLspManager(getSettings: () => ShellSettings): WorkspaceLspManager {
	return new WorkspaceLspManager(getSettings, () => app.getAppPath());
}
