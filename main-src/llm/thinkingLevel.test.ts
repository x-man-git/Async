import { describe, expect, it } from 'vitest';
import {
	openAICompatibleEffectiveTemperature,
	resolveRequestedTemperature,
} from './thinkingLevel.js';

describe('openAICompatibleEffectiveTemperature', () => {
	it('keeps requested temperature for ordinary chat models', () => {
		expect(openAICompatibleEffectiveTemperature('gpt-4o', 0.75)).toBe(0.75);
		expect(openAICompatibleEffectiveTemperature('deepseek-chat', 0)).toBe(0);
	});

	it('forces temperature 1 for GPT-5 / o-series reasoning models', () => {
		expect(openAICompatibleEffectiveTemperature('gpt-5', 0.75)).toBe(1);
		expect(openAICompatibleEffectiveTemperature('gpt-5-mini', 0)).toBe(1);
		expect(openAICompatibleEffectiveTemperature('o3-mini', 0.25)).toBe(1);
		expect(openAICompatibleEffectiveTemperature('o4-mini', 0.25)).toBe(1);
	});
});

describe('resolveRequestedTemperature', () => {
	it('uses default temperature in auto mode', () => {
		expect(resolveRequestedTemperature(0.75, 'auto', 1)).toBe(0.75);
		expect(resolveRequestedTemperature(0.3, undefined, 0.5)).toBe(0.3);
	});

	it('uses custom temperature when mode is custom and value is valid', () => {
		expect(resolveRequestedTemperature(0.75, 'custom', 1)).toBe(1);
		expect(resolveRequestedTemperature(0.75, 'custom', 0.35)).toBe(0.35);
	});

	it('falls back to default when custom value is missing or invalid', () => {
		expect(resolveRequestedTemperature(0.75, 'custom', undefined)).toBe(0.75);
		expect(resolveRequestedTemperature(0.75, 'custom', 3)).toBe(0.75);
	});
});
