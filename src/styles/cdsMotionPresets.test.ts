import { describe, expect, it } from 'vitest';
import {
	CDS_EASING,
	SPRING_BOUNCY,
	SPRING_GENTLE,
	SPRING_HEAVY_SNAP,
	SPRING_SNAPPY,
} from './cdsMotionPresets';

describe('cdsMotionPresets', () => {
	it('exposes the four CDS spring presets from open-claude-ui AGENTS.md', () => {
		expect(SPRING_BOUNCY).toMatchObject({ type: 'spring', stiffness: 600, damping: 30, mass: 1 });
		expect(SPRING_SNAPPY).toMatchObject({ type: 'spring', stiffness: 320, damping: 28, mass: 1 });
		expect(SPRING_GENTLE).toMatchObject({ type: 'spring', stiffness: 380, damping: 18, mass: 1 });
		expect(SPRING_HEAVY_SNAP).toMatchObject({
			type: 'spring',
			stiffness: 1200,
			damping: 80,
			mass: 0.1,
		});
		expect(CDS_EASING.EASE_OUT_EXPO).toContain('cubic-bezier');
	});
});
