import type { ComposerMode } from './composerMode.js';

export type SystemPromptSections = {
	staticText: string;
	dynamicText: string;
	fullText: string;
};

function modeBlock(_mode: ComposerMode): string {
	return [
		'You are Async\'s coding agent.',
		'Explore the workspace, use tools when needed, and implement or explain as the user asks.',
		'Use the same natural language as the user for thinking, narration, and natural-language tool arguments. Keep file paths, identifiers, and command/library names verbatim.',
		'Prefer small, incremental changes over large rewrites unless the user asks otherwise.',
	].join('\n');
}

export function composeSystem(baseSystem: string | undefined, mode: ComposerMode, agentAppend?: string): string {
	const base = (baseSystem ?? '').trim();
	const block = modeBlock(mode);
	let core = !base ? block : `${base}\n\n---\n${block}`;
	const extra = (agentAppend ?? '').trim();
	if (extra) {
		core += `\n\n---\n${extra}`;
	}
	return core;
}

export function composeSystemSections(
	baseSystem: string | undefined,
	mode: ComposerMode,
	agentAppend?: string
): SystemPromptSections {
	const base = (baseSystem ?? '').trim();
	const block = modeBlock(mode);
	const staticText = (!base ? block : `${base}\n\n---\n${block}`).trim();
	const dynamicText = (agentAppend ?? '').trim();
	const fullText = dynamicText ? `${staticText}\n\n---\n${dynamicText}` : staticText;
	return {
		staticText,
		dynamicText,
		fullText,
	};
}

export function temperatureForMode(_mode: ComposerMode): number {
	return 0.75;
}
