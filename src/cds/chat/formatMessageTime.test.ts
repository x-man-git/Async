import { describe, expect, it } from 'vitest';
import { formatMessageTimeLabel, resolveMessageTimeLabel } from './formatMessageTime';

describe('formatMessageTimeLabel', () => {
	it('returns null for missing timestamps', () => {
		expect(formatMessageTimeLabel(undefined)).toBeNull();
		expect(formatMessageTimeLabel(null)).toBeNull();
		expect(formatMessageTimeLabel(0)).toBeNull();
	});

	it('formats a compact clock label', () => {
		const label = formatMessageTimeLabel(Date.UTC(2026, 11, 7, 2, 1));
		expect(label).toMatch(/\d{1,2}:\d{2}/);
	});

	it('resolveMessageTimeLabel can fall back to now', () => {
		expect(resolveMessageTimeLabel(undefined)).toBeNull();
		expect(resolveMessageTimeLabel(undefined, { fallbackNow: true, now: Date.UTC(2026, 11, 7, 10, 1) })).toMatch(
			/\d{1,2}:\d{2}/
		);
	});
});
