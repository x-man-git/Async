/**
 * Claude Design System (CDS) spring presets — plain objects for Async.
 *
 * Values match open-claude-ui `code-examples/ClaudeMotionPresets.ts`
 * (AGENTS.md §2). Kept free of framer-motion so the renderer can use them
 * with CSS or any motion library.
 */

export type CdsSpringPreset = {
	type: 'spring';
	stiffness: number;
	damping: number;
	mass: number;
};

/** Mic / voice-bar style micro-bounce (+8.8% overshoot). */
export const SPRING_BOUNCY: CdsSpringPreset = {
	type: 'spring',
	stiffness: 600,
	damping: 30,
	mass: 1.0,
};

/** Drag-release rebound (+1.9% overshoot). */
export const SPRING_SNAPPY: CdsSpringPreset = {
	type: 'spring',
	stiffness: 320,
	damping: 28,
	mass: 1.0,
};

/**
 * Project-local mid-elasticity preset from open-claude-ui (not a Claude
 * client observation). Prefer SPRING_SNAPPY / SPRING_BOUNCY when unsure.
 */
export const SPRING_GENTLE: CdsSpringPreset = {
	type: 'spring',
	stiffness: 380,
	damping: 18,
	mass: 1.0,
};

/** File-viewer panel width — overdamped, zero overshoot. */
export const SPRING_HEAVY_SNAP: CdsSpringPreset = {
	type: 'spring',
	stiffness: 1200,
	damping: 80,
	mass: 0.1,
};

export const CDS_EASING = {
	OVERSHOOT: 'cubic-bezier(0.34, 1.3, 0.64, 1)',
	EASE_OUT_EXPO: 'cubic-bezier(0.16, 1, 0.3, 1)',
	DECEL: 'cubic-bezier(0.165, 0.84, 0.44, 1)',
	SHARP_PRESS: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const;
