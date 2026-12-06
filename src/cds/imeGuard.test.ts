import { describe, expect, it } from 'vitest';
import { isImeCompositionEvent } from './imeGuard';

describe('isImeCompositionEvent', () => {
	it('ignores a normal Enter', () => {
		expect(isImeCompositionEvent({ keyCode: 13, nativeEvent: { keyCode: 13, isComposing: false } })).toBe(false);
	});

	it('blocks Enter while the IME is composing', () => {
		expect(isImeCompositionEvent({ isComposing: true, nativeEvent: { isComposing: true, keyCode: 13 } })).toBe(true);
	});

	it('blocks the keyCode 229 composition confirm used by CJK IMEs', () => {
		expect(isImeCompositionEvent({ nativeEvent: { keyCode: 229, isComposing: false } })).toBe(true);
	});
});
