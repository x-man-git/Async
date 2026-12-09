/** Keep in sync with renderer `ComposerPlusMenu.ComposerMode`. Product is agent-only. */
export const COMPOSER_MODES = ['agent'] as const;
export type ComposerMode = (typeof COMPOSER_MODES)[number];

/** Coerce any legacy stored/IPC mode (plan/ask/debug/team/…) to agent. */
export function parseComposerMode(_raw?: unknown): ComposerMode {
	return 'agent';
}
