import { skillInvocationWire, slashCommandWire, type ComposerSegment } from './composerSegments';

type Props = {
	segments: ComposerSegment[];
	/** Kept for API compatibility; file attachments render above the bubble via UserMessageAttachments */
	onFileClick?: (relPath: string) => void;
};

/**
 * Sent user message body: text / slash / skill chips only.
 * File attachments are rendered above the bubble (CDS UserMessageBubble).
 */
export function UserMessageRich({ segments }: Props) {
	const body = segments.filter((s) => s.kind !== 'file');
	if (body.length === 0) {
		return null;
	}
	return (
		<div className="ref-msg-user-rich" data-cds="user-message-rich">
			{body.map((s) =>
				s.kind === 'text' ? (
					<span key={s.id} className="ref-msg-user-rich-text">
						{s.text}
					</span>
				) : s.kind === 'command' ? (
					<span
						key={s.id}
						className="ref-inline-slash-chip ref-inline-slash-chip--readonly"
						aria-hidden
					>
						<span className="ref-inline-slash-chip-label">{slashCommandWire(s.command)}</span>
					</span>
				) : s.kind === 'skill' ? (
					<span
						key={s.id}
						className="ref-inline-skill-chip ref-inline-skill-chip--readonly"
						title={s.name ? `${s.name} · ${skillInvocationWire(s.slug)}` : skillInvocationWire(s.slug)}
						aria-hidden
					>
						<span className="ref-inline-skill-chip-label">{s.name || skillInvocationWire(s.slug)}</span>
					</span>
				) : null
			)}
		</div>
	);
}
