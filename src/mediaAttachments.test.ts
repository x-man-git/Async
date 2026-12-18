import { describe, expect, it } from 'vitest';
import {
	COMPOSER_IMAGE_PICKER_EXTS,
	extensionBadge,
	formatFileSizeBytes,
	isAudioPath,
	isCanonicalImagePath,
	isMediaPath,
	isVideoPath,
	mediaKindFromPath,
	truncateFileNameMid,
} from './mediaAttachments';
import { imageMimeFromExt, isImagePath } from './messageParts';
import { mergeAdjacentText, segmentsTrimmedEmpty, type ComposerSegment } from './composerSegments';

describe('mediaAttachments classification', () => {
	it('classifies canonical images / video / audio', () => {
		expect(isCanonicalImagePath('a/b.png')).toBe(true);
		expect(isCanonicalImagePath('x.BMP')).toBe(false);
		expect(isCanonicalImagePath('x.svg')).toBe(false);
		expect(isVideoPath('demo.mp4')).toBe(true);
		expect(isAudioPath('note.m4a')).toBe(true);
		expect(isMediaPath('clip.webm')).toBe(true);
		expect(mediaKindFromPath('a.png')).toBe('image');
		expect(mediaKindFromPath('a.mp4')).toBe('video');
		expect(mediaKindFromPath('a.mp3')).toBe('audio');
		expect(mediaKindFromPath('a.ts')).toBe('file');
	});

	it('keeps picker extensions aligned with messageParts isImagePath', () => {
		for (const ext of COMPOSER_IMAGE_PICKER_EXTS) {
			expect(isImagePath(`file.${ext}`)).toBe(true);
			expect(imageMimeFromExt(ext)).toBeTruthy();
		}
		expect(isImagePath('file.bmp')).toBe(false);
		expect(isImagePath('file.svg')).toBe(false);
	});

	it('mid-truncates while preserving extension with a single Unicode ellipsis', () => {
		const long = truncateFileNameMid('dashboard-mockup-final-v2.png', 14);
		expect(long.ext).toBe('.png');
		expect(long.display.endsWith('.png')).toBe(true);
		expect(long.display.includes('…')).toBe(true);
		expect(long.display.includes('...')).toBe(false);
		expect(long.display.includes('....')).toBe(false);
		expect(long.head.endsWith('…')).toBe(true);
		const demo = truncateFileNameMid('demo-recording.mp4', 14);
		expect(demo.display).toMatch(/….mp4$/);
		expect(demo.display).not.toMatch(/\.\.\./);
		expect(truncateFileNameMid('short.png', 18).display).toBe('short.png');
		expect(extensionBadge('voice-note.mp3')).toBe('MP3');
	});

	it('formats file sizes with tabular-friendly units', () => {
		expect(formatFileSizeBytes(0)).toBe('0 B');
		expect(formatFileSizeBytes(4200)).toMatch(/^4\.1\d* KB$/);
		expect(formatFileSizeBytes(12.4 * 1024 * 1024)).toMatch(/MB$/);
		expect(formatFileSizeBytes(undefined)).toBe('');
	});
});

describe('mergeAdjacentText mutation safety', () => {
	it('does not mutate input segment objects when merging', () => {
		const a: ComposerSegment = { id: '1', kind: 'text', text: 'hello' };
		const b: ComposerSegment = { id: '2', kind: 'text', text: ' world' };
		const input = [a, b];
		const out = mergeAdjacentText(input);
		expect(out).toHaveLength(1);
		expect(out[0]).toEqual({ id: '1', kind: 'text', text: 'hello world' });
		expect(a.text).toBe('hello');
		expect(b.text).toBe(' world');
	});
});

describe('segmentsTrimmedEmpty with pending attachments', () => {
	it('treats attach-only composer state as non-empty', () => {
		expect(
			segmentsTrimmedEmpty([
				{ id: 'f', kind: 'file', path: 'shot.png', attach: true },
			])
		).toBe(false);
		expect(segmentsTrimmedEmpty([{ id: 't', kind: 'text', text: '   ' }])).toBe(true);
	});
});
