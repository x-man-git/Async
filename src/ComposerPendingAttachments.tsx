import { AttachmentCard } from './cds/chat/AttachmentCard';
import type { ComposerSegment } from './composerSegments';
import { useWorkspaceMediaUrl } from './hooks/useWorkspaceMediaUrl';
import { isCanonicalImagePath, mediaKindFromPath } from './mediaAttachments';

type FileSeg = Extract<ComposerSegment, { kind: 'file' }>;

type Props = {
	attachments: FileSeg[];
	onRemove: (id: string) => void;
	onOpen?: (relPath: string) => void;
};

function PendingAttachmentItem({
	seg,
	onRemove,
	onOpen,
}: {
	seg: FileSeg;
	onRemove: () => void;
	onOpen?: (relPath: string) => void;
}) {
	const kind = mediaKindFromPath(seg.path);
	const wantThumb = kind === 'image' || isCanonicalImagePath(seg.path);
	const { url } = useWorkspaceMediaUrl(seg.path, wantThumb);
	const sizeBytes = seg.sizeBytes ?? seg.imageMeta?.sizeBytes;

	return (
		<AttachmentCard
			id={seg.id}
			path={seg.path}
			sizeBytes={sizeBytes}
			thumbnailUrl={wantThumb ? url : null}
			layout={wantThumb ? 'tile' : kind === 'video' || kind === 'audio' ? 'tile' : 'chip'}
			onRemove={onRemove}
			onClick={onOpen ? () => onOpen(seg.path) : undefined}
		/>
	);
}

/**
 * CDS pending-attachments row above the composer text input.
 */
export function ComposerPendingAttachments({ attachments, onRemove, onOpen }: Props) {
	if (attachments.length === 0) {
		return null;
	}
	return (
		<div
			className="cds-composer-attachments"
			data-cds-composer-attachments=""
			data-testid="composer-pending-attachments"
		>
			{attachments.map((seg) => (
				<PendingAttachmentItem
					key={seg.id}
					seg={seg}
					onRemove={() => onRemove(seg.id)}
					onOpen={onOpen}
				/>
			))}
		</div>
	);
}
