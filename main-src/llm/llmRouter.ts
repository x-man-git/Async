import type { ChatMessage } from '../threadStore.js';
import type { ShellSettings } from '../settingsStore.js';
import { streamAnthropic } from './anthropicAdapter.js';
import { streamGemini } from './geminiAdapter.js';
import { streamOpenAICompatible } from './openaiAdapter.js';
import type { StreamHandlers, UnifiedChatOptions } from './types.js';
import { modeExpandsWorkspaceFileContext } from './workspaceContextExpand.js';
import { resolveMessagesForSend, type SendableMessage } from './sendResolved.js';

/**
 * Plain streaming chat for ask/debug (and any non-Codex path).
 * Agent/plan multi-turn tools run via Codex App Server (`runCodexChatTurn`), not this router.
 * When messages include `parts`, structured send resolution applies; text file mentions stay as path hints.
 */

export async function streamChatUnified(
	settings: ShellSettings,
	messages: ChatMessage[],
	options: UnifiedChatOptions,
	handlers: StreamHandlers
): Promise<void> {
	const forModel: SendableMessage[] = modeExpandsWorkspaceFileContext(options.mode)
		? await resolveMessagesForSend(messages, options.workspaceRoot ?? null)
		: messages.map((m) => ({ ...m }));
	switch (options.paradigm) {
		case 'anthropic':
			await streamAnthropic(settings, forModel, options, handlers);
			return;
		case 'gemini':
			await streamGemini(settings, forModel, options, handlers);
			return;
		case 'openai-compatible':
		default:
			await streamOpenAICompatible(settings, forModel, options, handlers);
	}
}
