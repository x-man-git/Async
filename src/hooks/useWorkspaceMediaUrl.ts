import { useEffect, useState } from 'react';
import { isAudioPath, isCanonicalImagePath, isVideoPath, mediaMimeFromPath } from '../mediaAttachments';

export type WorkspaceMediaUrlKind = 'image' | 'video' | 'audio' | null;

/**
 * Load a workspace-relative file as a data URL for thumbnails / playback.
 * Uses `fs:readTextPreview` (imageUrl / mediaUrl) when available.
 */
export function useWorkspaceMediaUrl(
	relPath: string | null | undefined,
	enabled = true
): { url: string | null; kind: WorkspaceMediaUrlKind; loading: boolean } {
	const [url, setUrl] = useState<string | null>(null);
	const [kind, setKind] = useState<WorkspaceMediaUrlKind>(null);
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		const path = typeof relPath === 'string' ? relPath.replace(/\\/g, '/').trim() : '';
		if (!enabled || !path) {
			setUrl(null);
			setKind(null);
			setLoading(false);
			return;
		}
		const inferred: WorkspaceMediaUrlKind = isCanonicalImagePath(path)
			? 'image'
			: isVideoPath(path)
				? 'video'
				: isAudioPath(path)
					? 'audio'
					: null;
		setKind(inferred);
		if (!inferred) {
			setUrl(null);
			setLoading(false);
			return;
		}

		let cancelled = false;
		setLoading(true);
		const shell = typeof window !== 'undefined' ? window.asyncShell : undefined;
		void (async () => {
			try {
				if (!shell?.invoke) {
					if (!cancelled) {
						setUrl(null);
						setLoading(false);
					}
					return;
				}
				const r = (await shell.invoke('fs:readTextPreview', path)) as {
					ok?: boolean;
					imageUrl?: string;
					mediaUrl?: string;
					previewKind?: string;
				};
				if (cancelled) return;
				const next =
					(typeof r?.imageUrl === 'string' && r.imageUrl) ||
					(typeof r?.mediaUrl === 'string' && r.mediaUrl) ||
					null;
				setUrl(next);
			} catch {
				if (!cancelled) setUrl(null);
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [relPath, enabled]);

	return { url, kind, loading };
}

/** Batch-load media URLs for a list of relative paths (message gallery). */
export function useWorkspaceMediaUrlMap(
	relPaths: readonly string[],
	enabled = true
): Record<string, string> {
	const [map, setMap] = useState<Record<string, string>>({});
	const key = relPaths.join('\u0001');

	useEffect(() => {
		if (!enabled || relPaths.length === 0) {
			setMap({});
			return;
		}
		let cancelled = false;
		const shell = typeof window !== 'undefined' ? window.asyncShell : undefined;
		void (async () => {
			const next: Record<string, string> = {};
			if (!shell?.invoke) {
				if (!cancelled) setMap({});
				return;
			}
			await Promise.all(
				relPaths.map(async (raw) => {
					const path = raw.replace(/\\/g, '/').trim();
					if (!path) return;
					if (!isCanonicalImagePath(path) && !isVideoPath(path) && !isAudioPath(path)) {
						return;
					}
					try {
						const r = (await shell.invoke('fs:readTextPreview', path)) as {
							imageUrl?: string;
							mediaUrl?: string;
						};
						const url =
							(typeof r?.imageUrl === 'string' && r.imageUrl) ||
							(typeof r?.mediaUrl === 'string' && r.mediaUrl) ||
							null;
						if (url) next[path] = url;
					} catch {
						/* skip */
					}
				})
			);
			if (!cancelled) setMap(next);
		})();
		return () => {
			cancelled = true;
		};
		// key captures relPaths contents
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key, enabled]);

	return map;
}

export function mediaKindForLightbox(relPath: string): 'image' | 'video' {
	return isVideoPath(relPath) ? 'video' : 'image';
}

export function guessMimeFallback(relPath: string): string {
	return mediaMimeFromPath(relPath) ?? 'application/octet-stream';
}
