import { useMemo, useState } from 'react';
import { AttachmentCard } from './cds/chat/AttachmentCard';
import { MediaLightboxViewer, type MediaLightboxItem } from './cds/chat/MediaLightboxViewer';
import type { ComposerSegment } from './composerSegments';
import { useWorkspaceMediaUrlMap } from './hooks/useWorkspaceMediaUrl';
import {
	isAudioPath,
	isCanonicalImagePath,
	isVideoPath,
	mediaKindFromPath,
} from './mediaAttachments';

type FileSeg = Extract<ComposerSegment, { kind: 'file' }>;

type Props = {
	files: FileSeg[];
	onFileClick: (relPath: string) => void;
};

function SentAttachmentItem({
	seg,
	url,
	onOpenLightbox,
	onFileClick,
}: {
	seg: FileSeg;
	url: string | null;
	onOpenLightbox: () => void;
	onFileClick: (relPath: string) => void;
}) {
	const kind = mediaKindFromPath(seg.path);
	const sizeBytes = seg.sizeBytes ?? seg.imageMeta?.sizeBytes;
	const isImage = kind === 'image' || isCanonicalImagePath(seg.path);
	const isVideo = kind === 'video' || isVideoPath(seg.path);
	const isAudio = kind === 'audio' || isAudioPath(seg.path);

	if (isImage) {
		return (
			<button
				type="button"
				className="cds-user-attachment-image-btn"
				onClick={(e) => {
					e.preventDefault();
					e.stopPropagation();
					if (url) onOpenLightbox();
					else onFileClick(seg.path);
				}}
				aria-label={seg.path}
			>
				{url ? (
					<img src={url} alt="" className="cds-user-attachment-image" draggable={false} />
				) : (
					<AttachmentCard path={seg.path} sizeBytes={sizeBytes} layout="message" />
				)}
			</button>
		);
	}

	if (isVideo) {
		return (
			<AttachmentCard
				path={seg.path}
				sizeBytes={sizeBytes}
				layout="message"
				onClick={() => {
					if (url) onOpenLightbox();
					else onFileClick(seg.path);
				}}
			/>
		);
	}

	if (isAudio) {
		return (
			<AttachmentCard
				path={seg.path}
				sizeBytes={sizeBytes}
				layout="message"
				audioUrl={url}
				onClick={() => onFileClick(seg.path)}
			/>
		);
	}

	return (
		<AttachmentCard
			path={seg.path}
			sizeBytes={sizeBytes}
			layout="message"
			onClick={() => onFileClick(seg.path)}
		/>
	);
}

/**
 * CDS sent-message attachments rendered above the user text bubble.
 */
export function UserMessageAttachments({ files, onFileClick }: Props) {
	const paths = useMemo(() => files.map((f) => f.path), [files]);
	const urlMap = useWorkspaceMediaUrlMap(paths, files.length > 0);
	const [lightboxOpen, setLightboxOpen] = useState(false);
	const [lightboxIndex, setLightboxIndex] = useState(0);

	const lightboxItems = useMemo<MediaLightboxItem[]>(() => {
		const out: MediaLightboxItem[] = [];
		for (const f of files) {
			const url = urlMap[f.path.replace(/\\/g, '/')];
			if (!url) continue;
			if (isCanonicalImagePath(f.path) || isVideoPath(f.path)) {
				out.push({
					id: f.id,
					url,
					alt: f.path,
					kind: isVideoPath(f.path) ? 'video' : 'image',
				});
			}
		}
		return out;
	}, [files, urlMap]);

	if (files.length === 0) {
		return null;
	}

	return (
		<>
			<div className="cds-user-message-attachments" data-testid="user-message-attachments">
				{files.map((seg) => {
					const norm = seg.path.replace(/\\/g, '/');
					const url = urlMap[norm] ?? null;
					const openLightbox = () => {
						const idx = lightboxItems.findIndex((it) => String(it.id) === seg.id);
						setLightboxIndex(idx >= 0 ? idx : 0);
						setLightboxOpen(true);
					};
					return (
						<SentAttachmentItem
							key={seg.id}
							seg={seg}
							url={url}
							onOpenLightbox={openLightbox}
							onFileClick={onFileClick}
						/>
					);
				})}
			</div>
			<MediaLightboxViewer
				items={lightboxItems}
				initialIndex={lightboxIndex}
				isOpen={lightboxOpen && lightboxItems.length > 0}
				onClose={() => setLightboxOpen(false)}
			/>
		</>
	);
}

/** Split file segments from text/command/skill for CDS bubble layout. */
export function partitionUserMessageSegments(segments: ComposerSegment[]): {
	files: FileSeg[];
	body: ComposerSegment[];
} {
	const files: FileSeg[] = [];
	const body: ComposerSegment[] = [];
	for (const s of segments) {
		if (s.kind === 'file') {
			files.push(s);
		} else {
			body.push(s);
		}
	}
	return { files, body };
}
