/**
 * CDS MessageAttachmentsFile — tile / chip attachment card.
 */
import type { CSSProperties, MouseEvent } from 'react';
import {
	extensionBadge,
	fileBasename,
	fileCategoryFromPath,
	formatFileSizeBytes,
	truncateFileNameMid,
	type FileCategory,
} from '../../mediaAttachments';

export type AttachmentCardLayout = 'tile' | 'chip' | 'message';

export type AttachmentCardProps = {
	id?: string | number;
	/** Workspace-relative path or display name */
	path: string;
	name?: string;
	sizeBytes?: number | null;
	sizeLabel?: string;
	category?: FileCategory;
	/** Image thumbnail URL (data URL / blob). When set, tile renders object-cover preview. */
	thumbnailUrl?: string | null;
	/** Inline audio player for sent-message layout */
	audioUrl?: string | null;
	uploading?: boolean;
	uploadProgress?: number;
	onRemove?: () => void;
	onClick?: () => void;
	layout?: AttachmentCardLayout;
	className?: string;
};

function categoryBadgeClass(category: FileCategory): { bg: string; text: string } {
	switch (category) {
		case 'code':
			return { bg: 'bg-clay/10', text: 'text-clay' };
		case 'pdf':
			return { bg: 'bg-red-500/10', text: 'text-red-500' };
		case 'image':
			return { bg: 'bg-emerald-500/10', text: 'text-emerald-500' };
		case 'video':
			return { bg: 'bg-violet-500/10', text: 'text-violet-400' };
		case 'audio':
			return { bg: 'bg-sky-500/10', text: 'text-sky-400' };
		case 'text':
			return { bg: 'bg-blue-500/10', text: 'text-blue-500' };
		case 'archive':
			return { bg: 'bg-amber-500/10', text: 'text-amber-500' };
		default:
			return { bg: 'bg-neutral-200/50 dark:bg-neutral-800', text: 'text-neutral-500' };
	}
}

export function withAttachmentTransition(update: () => void): void {
	const doc =
		typeof document !== 'undefined'
			? (document as Document & { startViewTransition?: (cb: () => void) => void })
			: null;
	if (typeof doc?.startViewTransition === 'function') {
		doc.startViewTransition(update);
	} else {
		update();
	}
}

export function AttachmentCard({
	id,
	path,
	name,
	sizeBytes,
	sizeLabel,
	category: categoryProp,
	thumbnailUrl,
	audioUrl,
	uploading = false,
	uploadProgress,
	onRemove,
	onClick,
	layout = 'tile',
	className = '',
}: AttachmentCardProps) {
	const displayName = name || fileBasename(path);
	const category = categoryProp ?? fileCategoryFromPath(path);
	const badge = extensionBadge(path);
	const badgeStyle = categoryBadgeClass(category);
	const size =
		sizeLabel ||
		(typeof sizeBytes === 'number' ? formatFileSizeBytes(sizeBytes) : '') ||
		(uploading && uploadProgress !== undefined ? `${uploadProgress}%` : '');
	const truncated = truncateFileNameMid(displayName, layout === 'tile' ? 14 : 20);
	const vtStyle =
		id != null
			? ({ '--cds-attachment-vt-name': `attachment-${id}` } as CSSProperties)
			: undefined;

	const removeBtn = onRemove ? (
		<button
			type="button"
			data-cds-attachment-remove=""
			onClick={(e: MouseEvent) => {
				e.stopPropagation();
				onRemove();
			}}
			className={
				layout === 'chip'
					? 'cds-attachment-remove cds-attachment-remove--chip'
					: 'cds-attachment-remove cds-attachment-remove--float'
			}
			aria-label="Remove attachment"
		>
			×
		</button>
	) : null;

	if (layout === 'chip') {
		return (
			<div
				data-cds="MessageAttachmentsFile"
				data-layout="chip"
				data-cds-attachment=""
				onClick={onClick}
				className={`cds-attachment-chip group/tile ${uploading ? 'is-uploading' : ''} ${className}`.trim()}
				style={vtStyle}
				role={onClick ? 'button' : undefined}
				tabIndex={onClick ? 0 : undefined}
				onKeyDown={
					onClick
						? (e) => {
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									onClick();
								}
							}
						: undefined
				}
			>
				<span className={`cds-attachment-badge ${badgeStyle.bg} ${badgeStyle.text}`}>{badge}</span>
				<span className="cds-attachment-name" title={displayName}>
					<span className="cds-attachment-name-head">{truncated.head}</span>
					<span className="cds-attachment-name-ext">{truncated.ext}</span>
				</span>
				{size ? <span className="cds-attachment-size font-mono tabular-nums">{size}</span> : null}
				{removeBtn}
			</div>
		);
	}

	if (layout === 'message') {
		return (
			<div
				data-cds="MessageAttachmentsFile"
				data-layout="message"
				data-cds-attachment=""
				onClick={onClick}
				className={`cds-attachment-message group/tile ${className}`.trim()}
				style={vtStyle}
				role={onClick ? 'button' : undefined}
				tabIndex={onClick ? 0 : undefined}
				onKeyDown={
					onClick
						? (e) => {
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									onClick();
								}
							}
						: undefined
				}
			>
				<div className="cds-attachment-message-thumb">
					{thumbnailUrl ? (
						<img src={thumbnailUrl} alt="" className="cds-attachment-message-img" draggable={false} />
					) : (
						<span className={`cds-attachment-badge cds-attachment-badge--lg ${badgeStyle.bg} ${badgeStyle.text}`}>
							{badge}
						</span>
					)}
				</div>
				<div className="cds-attachment-message-meta min-w-0">
					<div className="cds-attachment-message-name" title={displayName}>
						{displayName}
					</div>
					{size ? <div className="cds-attachment-size font-mono tabular-nums">{size}</div> : null}
					{audioUrl ? (
						<audio
							className="cds-attachment-audio"
							controls
							preload="metadata"
							src={audioUrl}
							onClick={(e) => e.stopPropagation()}
						/>
					) : null}
				</div>
			</div>
		);
	}

	/* tile */
	return (
		<div
			data-cds="MessageAttachmentsFile"
			data-layout="tile"
			data-cds-attachment=""
			onClick={onClick}
			className={`cds-attachment-tile group/tile ${thumbnailUrl ? 'cds-attachment-tile--thumb' : ''} ${
				uploading ? 'is-uploading' : ''
			} ${className}`.trim()}
			style={vtStyle}
			role={onClick ? 'button' : undefined}
			tabIndex={onClick ? 0 : undefined}
			title={displayName}
			onKeyDown={
				onClick
					? (e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								onClick();
							}
						}
					: undefined
			}
		>
			<div className="cds-attachment-tile-media">
				{thumbnailUrl ? (
					<img src={thumbnailUrl} alt="" className="cds-attachment-tile-img" draggable={false} />
				) : null}
				<div className="cds-attachment-tile-top">
					<span className={`cds-attachment-badge ${badgeStyle.bg} ${badgeStyle.text}`}>{badge}</span>
				</div>
				{!thumbnailUrl ? (
					<div className="cds-attachment-tile-footer">
						<div className="cds-attachment-name" title={displayName}>
							<span className="cds-attachment-name-head">{truncated.head}</span>
							<span className="cds-attachment-name-ext">{truncated.ext}</span>
						</div>
						{size || uploading ? (
							<p className="cds-attachment-size font-mono tabular-nums">
								{uploading && uploadProgress === undefined ? 'Uploading…' : size}
							</p>
						) : null}
					</div>
				) : null}
				{uploading ? (
					<div className="cds-attachment-upload-bar">
						<div className="cds-attachment-upload-fill" style={{ width: `${uploadProgress ?? 45}%` }} />
					</div>
				) : null}
			</div>
			{removeBtn}
		</div>
	);
}
