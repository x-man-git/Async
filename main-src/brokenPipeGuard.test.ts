import { afterEach, describe, expect, it } from 'vitest';
import {
	installBrokenPipeGuards,
	isBrokenPipeError,
	resetBrokenPipeGuardsForTests,
} from './brokenPipeGuard';

describe('isBrokenPipeError', () => {
	it('recognizes EPIPE and destroyed streams', () => {
		expect(isBrokenPipeError(Object.assign(new Error('broken pipe'), { code: 'EPIPE' }))).toBe(
			true
		);
		expect(
			isBrokenPipeError(Object.assign(new Error('destroyed'), { code: 'ERR_STREAM_DESTROYED' }))
		).toBe(true);
		expect(isBrokenPipeError(Object.assign(new Error('other'), { code: 'ENOENT' }))).toBe(false);
		expect(isBrokenPipeError(new Error('no code'))).toBe(false);
		expect(isBrokenPipeError(null)).toBe(false);
	});
});

describe('installBrokenPipeGuards', () => {
	afterEach(() => {
		resetBrokenPipeGuardsForTests();
	});

	it('swallows console.log throws that are EPIPE', () => {
		const originalLog = console.log;
		console.log = () => {
			throw Object.assign(new Error('EPIPE: broken pipe, write'), { code: 'EPIPE' });
		};
		try {
			installBrokenPipeGuards();
			expect(() => console.log('session event')).not.toThrow();
		} finally {
			console.log = originalLog;
			resetBrokenPipeGuardsForTests();
			// Re-install wraps the restored method for subsequent tests in this process.
			installBrokenPipeGuards();
		}
	});

	it('rethrows non-EPIPE console failures', () => {
		const originalLog = console.log;
		console.log = () => {
			throw Object.assign(new Error('boom'), { code: 'ENOENT' });
		};
		try {
			installBrokenPipeGuards();
			expect(() => console.log('fail')).toThrow(/boom/);
		} finally {
			console.log = originalLog;
			resetBrokenPipeGuardsForTests();
			installBrokenPipeGuards();
		}
	});

	it('is idempotent', () => {
		installBrokenPipeGuards();
		installBrokenPipeGuards();
		expect(isBrokenPipeError({ code: 'EPIPE' })).toBe(true);
	});
});
