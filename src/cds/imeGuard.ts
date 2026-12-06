/**
 * CJK IME composition guard from open-claude-ui AGENTS.md.
 * Enter during composition (or keyCode 229) must not send the composer.
 */
export function isImeCompositionEvent(event: {
	nativeEvent?: { isComposing?: boolean; keyCode?: number };
	isComposing?: boolean;
	keyCode?: number;
}): boolean {
	const native = event.nativeEvent;
	if (event.isComposing || native?.isComposing) {
		return true;
	}
	const keyCode = native?.keyCode ?? event.keyCode;
	return keyCode === 229;
}
