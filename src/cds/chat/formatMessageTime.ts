/**
 * Compact clock label for CDS message chrome (e.g. "10:01").
 * Returns null when timestamp is missing/invalid so callers can omit the slot.
 */
export function formatMessageTimeLabel(createdAt?: number | null, now = Date.now()): string | null {
	void now;
	if (createdAt == null || !Number.isFinite(createdAt) || createdAt <= 0) {
		return null;
	}
	try {
		return new Date(createdAt).toLocaleTimeString(undefined, {
			hour: '2-digit',
			minute: '2-digit',
		});
	} catch {
		return null;
	}
}

/** Prefer a stored stamp; otherwise fall back to "now" for the live trailing turn. */
export function resolveMessageTimeLabel(
	createdAt: number | null | undefined,
	opts?: { fallbackNow?: boolean; now?: number }
): string | null {
	const fromStamp = formatMessageTimeLabel(createdAt, opts?.now);
	if (fromStamp) {
		return fromStamp;
	}
	if (opts?.fallbackNow) {
		return formatMessageTimeLabel(opts.now ?? Date.now(), opts.now);
	}
	return null;
}
