/**
 * Media attachment helpers: type classification, mid-truncation, size formatting.
 * Aligns composer / bubble / preview with CDS MessageAttachmentsFile.
 */

export type MediaAttachmentKind = 'image' | 'video' | 'audio' | 'file';

export type FileCategory = 'code' | 'pdf' | 'image' | 'video' | 'audio' | 'text' | 'archive' | 'general';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'opus']);

const IMAGE_EXT_TO_MIME: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif',
};

const VIDEO_EXT_TO_MIME: Record<string, string> = {
	mp4: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm',
	mkv: 'video/x-matroska',
	avi: 'video/x-msvideo',
	m4v: 'video/x-m4v',
};

const AUDIO_EXT_TO_MIME: Record<string, string> = {
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	m4a: 'audio/mp4',
	aac: 'audio/aac',
	ogg: 'audio/ogg',
	flac: 'audio/flac',
	opus: 'audio/opus',
};

export function fileExtOf(pathOrName: string): string {
	const base = pathOrName.replace(/\\/g, '/').split('/').pop() || pathOrName;
	const i = base.lastIndexOf('.');
	return i >= 0 ? base.slice(i + 1).toLowerCase() : '';
}

export function fileBasename(pathOrName: string): string {
	const n = pathOrName.replace(/\\/g, '/');
	return n.split('/').pop() || n;
}

/** Canonical image set for image_ref / Codex multimodal (matches messageParts). */
export function isCanonicalImageExt(ext: string): boolean {
	return IMAGE_EXTS.has(ext.replace(/^\./, '').toLowerCase());
}

export function isCanonicalImagePath(relPath: string): boolean {
	return isCanonicalImageExt(fileExtOf(relPath));
}

export function isVideoPath(relPath: string): boolean {
	return VIDEO_EXTS.has(fileExtOf(relPath));
}

export function isAudioPath(relPath: string): boolean {
	return AUDIO_EXTS.has(fileExtOf(relPath));
}

export function isMediaPath(relPath: string): boolean {
	return isCanonicalImagePath(relPath) || isVideoPath(relPath) || isAudioPath(relPath);
}

export function mediaKindFromPath(relPath: string): MediaAttachmentKind {
	if (isCanonicalImagePath(relPath)) return 'image';
	if (isVideoPath(relPath)) return 'video';
	if (isAudioPath(relPath)) return 'audio';
	return 'file';
}

export function mediaMimeFromPath(relPath: string): string | null {
	const ext = fileExtOf(relPath);
	return IMAGE_EXT_TO_MIME[ext] ?? VIDEO_EXT_TO_MIME[ext] ?? AUDIO_EXT_TO_MIME[ext] ?? null;
}

export function fileCategoryFromPath(relPath: string): FileCategory {
	const ext = fileExtOf(relPath);
	if (IMAGE_EXTS.has(ext)) return 'image';
	if (VIDEO_EXTS.has(ext)) return 'video';
	if (AUDIO_EXTS.has(ext)) return 'audio';
	if (ext === 'pdf') return 'pdf';
	if (
		['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'rs', 'go', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'hpp', 'cs'].includes(
			ext
		)
	) {
		return 'code';
	}
	if (['txt', 'md', 'mdx', 'log', 'csv', 'json', 'jsonc', 'yml', 'yaml', 'toml'].includes(ext)) {
		return 'text';
	}
	if (['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz'].includes(ext)) {
		return 'archive';
	}
	return 'general';
}

/**
 * Bi-directional mid-truncation: keep stem head + extension, fold middle with ….
 */
export function truncateFileNameMid(
	fileName: string,
	maxLen = 18
): { head: string; ext: string; display: string } {
	const dotIndex = fileName.lastIndexOf('.');
	if (dotIndex <= 0) {
		if (fileName.length <= maxLen) {
			return { head: fileName, ext: '', display: fileName };
		}
		const head = `${fileName.slice(0, Math.max(1, maxLen - 1))}…`;
		return { head, ext: '', display: head };
	}
	const ext = fileName.slice(dotIndex);
	const stem = fileName.slice(0, dotIndex);
	if (fileName.length <= maxLen) {
		return { head: stem, ext, display: fileName };
	}
	const availableStemLen = Math.max(4, maxLen - ext.length - 1);
	const head = `${stem.slice(0, availableStemLen)}…`;
	return { head, ext, display: `${head}${ext}` };
}

export function formatFileSizeBytes(bytes: number | undefined | null): string {
	if (bytes == null || !Number.isFinite(bytes) || bytes < 0) {
		return '';
	}
	const units = ['B', 'KB', 'MB', 'GB'];
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const digits = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
	return `${value.toFixed(digits)} ${units[unit]}`;
}

export function extensionBadge(relPath: string): string {
	const ext = fileExtOf(relPath);
	return (ext || 'FILE').toUpperCase().slice(0, 4);
}

/** Composer file-picker extensions — must match isCanonicalImagePath / messageParts. */
export const COMPOSER_IMAGE_PICKER_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif'] as const;

/** Optional media entries for “Images + Media” picker. */
export const COMPOSER_MEDIA_PICKER_EXTS = [
	'mp4',
	'mov',
	'webm',
	'mkv',
	'avi',
	'm4v',
	'mp3',
	'wav',
	'm4a',
	'aac',
	'ogg',
	'flac',
] as const;
