import {
	type Dispatch,
	type KeyboardEvent,
	type RefObject,
	type SetStateAction,
	useCallback,
	useContext,
	useMemo,
} from 'react';
import { ComposerGitBranchRow, type ComposerContextMeterState } from './ComposerGitBranchRow';
import { ComposerActionsContext } from './ComposerActionsContext';
import { ComposerPendingAttachments } from './ComposerPendingAttachments';
import { ComposerRichInput } from './ComposerRichInput';
import {
	mergeComposerAttachSegments,
	newSegmentId,
	splitComposerAttachSegments,
	type ComposerSegment,
	type PersistedComposerAttachment,
} from './composerSegments';
import { useI18n } from './i18n';
import { IconArrowUp, IconImageOutline, IconMic, IconPlus, IconStop } from './icons';
import { type AtComposerSlot } from './useComposerAtMention';
import { isImeCompositionEvent } from './cds/imeGuard';

export type ComposerAnchorSlot = 'hero' | 'bottom' | 'inline';

type ComposerRef = RefObject<HTMLDivElement | null>;

interface ChatComposerProps {
	slot: ComposerAnchorSlot;
	variant?: 'stacked' | 'editor-hero';
	segments: ComposerSegment[];
	setSegments: Dispatch<SetStateAction<ComposerSegment[]>>;
	canSend: boolean;
	extraClass?: string;
	showGitBranchRow?: boolean;
	/** 当前模型在设置中配置了上下文窗口时显示 Git 行左侧圆环 */
	composerContextMeter?: ComposerContextMeterState | null;
	composerRichHeroRef: ComposerRef;
	composerRichBottomRef: ComposerRef;
	composerRichInlineRef: ComposerRef;
	plusAnchorHeroRef: ComposerRef;
	plusAnchorBottomRef: ComposerRef;
	plusAnchorInlineRef: ComposerRef;
	hasConversation: boolean;
	composerPlaceholder: string;
	followUpComposerPlaceholder: string;
	plusMenuOpen: boolean;
	awaitingReply: boolean;
	resendFromUserIndex: number | null;
	composerGitBranchAnchorRef: RefObject<HTMLButtonElement | null>;
	/** 打开 Git 分支菜单前关闭 + 菜单（稳定回调，避免 git 更新带动 composer props 失效） */
	onBeforeToggleGitBranchPicker?: () => void;
	setPlusMenuAnchorSlot: (slot: ComposerAnchorSlot) => void;
	setPlusMenuOpen: Dispatch<SetStateAction<boolean>>;
	/** 未传时尝试使用 ComposerActionsContext（App 根已提供） */
	onAbort?: () => void;
	onSend?: () => void;
	onNewThread?: () => void;
	onExplorerOpenFile?: (rel: string) => void;
	persistComposerAttachments: (files: File[]) => Promise<PersistedComposerAttachment[]>;
	syncComposerOverlays: (root: HTMLElement, slot: AtComposerSlot) => void;
	setResendFromUserIndex: Dispatch<SetStateAction<number | null>>;
	setInlineResendSegments: Dispatch<SetStateAction<ComposerSegment[]>>;
	skillInvokeKeyDown: (e: KeyboardEvent<HTMLDivElement>) => boolean;
	slashCommandKeyDown: (e: KeyboardEvent<HTMLDivElement>) => boolean;
	atMentionKeyDown: (e: KeyboardEvent<HTMLDivElement>) => boolean;
}

/**
 * Dialog / rail composer capsule.
 * Toolbar: CDS "+ Add content" (left) + clay send (right). No model pill / Thinking chip —
 * model config stays in Settings; thinking stream accordion stays in the conversation.
 */
export function ChatComposer({
	slot,
	variant = 'stacked',
	segments,
	setSegments,
	canSend,
	extraClass,
	showGitBranchRow = true,
	composerContextMeter = null,
	composerRichHeroRef,
	composerRichBottomRef,
	composerRichInlineRef,
	plusAnchorHeroRef,
	plusAnchorBottomRef,
	plusAnchorInlineRef,
	hasConversation,
	composerPlaceholder,
	followUpComposerPlaceholder,
	plusMenuOpen,
	awaitingReply,
	resendFromUserIndex,
	composerGitBranchAnchorRef,
	onBeforeToggleGitBranchPicker,
	setPlusMenuAnchorSlot,
	setPlusMenuOpen,
	onAbort,
	onSend,
	onNewThread,
	onExplorerOpenFile,
	persistComposerAttachments,
	syncComposerOverlays,
	setResendFromUserIndex,
	setInlineResendSegments,
	skillInvokeKeyDown,
	slashCommandKeyDown,
	atMentionKeyDown,
}: ChatComposerProps) {
	const { t } = useI18n();
	const injected = useContext(ComposerActionsContext);
	const onSendFn = injected?.onSend ?? onSend;
	const onAbortFn = injected?.onAbort ?? onAbort;
	const onNewThreadFn = injected?.onNewThread ?? onNewThread;
	const onExplorerOpenFileFn = injected?.onExplorerOpenFile ?? onExplorerOpenFile;
	if (!onSendFn || !onAbortFn || !onNewThreadFn || !onExplorerOpenFileFn) {
		throw new Error('ChatComposer requires onSend/onAbort/onNewThread/onExplorerOpenFile or ComposerActionsProvider');
	}
	const isHero = variant === 'editor-hero';
	const richRef =
		slot === 'hero'
			? composerRichHeroRef
			: slot === 'bottom'
				? composerRichBottomRef
				: composerRichInlineRef;
	const plusRef =
		slot === 'hero'
			? plusAnchorHeroRef
			: slot === 'bottom'
				? plusAnchorBottomRef
				: plusAnchorInlineRef;
	const isBottomSlot = slot === 'bottom';
	const inputPlaceholder =
		isBottomSlot && hasConversation ? followUpComposerPlaceholder : composerPlaceholder;
	const sendTitle = awaitingReply ? t('app.stopGeneration') : t('app.send');

	const { attachments: pendingAttachments, editor: editorSegments } = useMemo(
		() => splitComposerAttachSegments(segments),
		[segments]
	);

	const onEditorSegmentsChange = useCallback(
		(nextEditor: ComposerSegment[]) => {
			setSegments((prev) => {
				const { attachments } = splitComposerAttachSegments(prev);
				return mergeComposerAttachSegments(attachments, nextEditor);
			});
		},
		[setSegments]
	);

	const onRemovePendingAttachment = useCallback(
		(id: string) => {
			setSegments((prev) => prev.filter((s) => s.id !== id));
		},
		[setSegments]
	);

	const onComposerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if (isImeCompositionEvent(e)) return;
		if (skillInvokeKeyDown(e)) return;
		if (slashCommandKeyDown(e)) return;
		if (atMentionKeyDown(e)) return;
		if (e.key === 'Escape' && resendFromUserIndex !== null && slot === 'inline') {
			e.preventDefault();
			setResendFromUserIndex(null);
			setInlineResendSegments([]);
			return;
		}
		if (e.key === 'Tab' && e.shiftKey) {
			e.preventDefault();
			onNewThreadFn();
			return;
		}
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			onSendFn();
		}
	};

	const capsule = (
		<div
			className={[
				'ref-capsule',
				isHero ? 'ref-capsule--editor-rail-hero' : 'ref-capsule--stacked-chat',
				extraClass,
			]
				.filter(Boolean)
				.join(' ')}
			data-cds="ChatComposer"
		>
			<div className={isHero ? 'ref-composer-hero-body' : 'ref-composer-stacked-body'}>
				<ComposerPendingAttachments
					attachments={pendingAttachments}
					onRemove={onRemovePendingAttachment}
					onOpen={(rel) => onExplorerOpenFileFn(rel)}
				/>
				<ComposerRichInput
					innerRef={richRef}
					segments={editorSegments}
					onSegmentsChange={onEditorSegmentsChange}
					className={isHero ? 'ref-capsule-input' : 'ref-capsule-input ref-capsule-input--stacked-chat'}
					placeholder={inputPlaceholder}
					onFilePreview={(rel) => onExplorerOpenFileFn(rel)}
					onComposerAttachFiles={persistComposerAttachments}
					onAttachmentsPersisted={(atts) => {
						/* Parent App wires append via persist+append; ChatComposer merges into strip */
						if (atts.length === 0) return;
						setSegments((prev) => {
							const { attachments, editor } = splitComposerAttachSegments(prev);
							const added: Extract<ComposerSegment, { kind: 'file' }>[] = [];
							for (const att of atts) {
								const relPath = att.relPath.replace(/\\/g, '/').trim();
								if (!relPath) continue;
								added.push({
									id: newSegmentId(),
									kind: 'file',
									path: relPath,
									attach: true,
									imageMeta: att.imageMeta,
									sizeBytes: att.sizeBytes ?? att.imageMeta?.sizeBytes,
								});
							}
							return mergeComposerAttachSegments([...attachments, ...added], editor);
						});
					}}
					onRichInput={(root) => syncComposerOverlays(root, slot)}
					onRichSelect={(root) => syncComposerOverlays(root, slot)}
					onKeyDown={onComposerKeyDown}
				/>
			</div>
			<div className={isHero ? 'ref-capsule-bar ref-capsule-bar--editor-rail' : 'ref-capsule-bar ref-capsule-bar--stacked'}>
				<div className={isHero ? 'ref-editor-rail-bar-left' : 'ref-capsule-bar-start'}>
					<div className="ref-plus-anchor ref-editor-rail-mode-cluster" ref={plusRef}>
						<button
							type="button"
							className="ref-add-content-btn"
							data-cds="AddContentButton"
							aria-expanded={plusMenuOpen}
							aria-haspopup="menu"
							title={t('app.addPlusTitle')}
							aria-label={t('app.addPlusAria')}
							onClick={() => {
								setPlusMenuAnchorSlot(slot);
								setPlusMenuOpen((open) => !open);
							}}
						>
							<IconPlus className="ref-add-content-btn-ico" />
							<span className="ref-add-content-btn-label">Add content</span>
						</button>
					</div>
				</div>
				{isHero ? <div className="ref-capsule-bar-spacer" /> : null}
				<div className={isHero ? 'ref-editor-rail-bar-right' : 'ref-capsule-bar-end'}>
					{isHero ? (
						<button
							type="button"
							className="ref-mic-btn"
							disabled
							title={t('app.comingSoon')}
							aria-label={t('app.comingSoon')}
						>
							<IconImageOutline className="ref-mic-btn-svg" />
						</button>
					) : null}
					{/* Mic stays editor-hero only — CDS ChatComposer has no mic on the capsule bar */}
					{isHero ? (
						<button
							type="button"
							className="ref-mic-btn"
							disabled
							title={t('app.voiceSoonTitle')}
							aria-label={t('app.voiceSoonAria')}
						>
							<IconMic className="ref-mic-btn-svg" />
						</button>
					) : null}
					<button
						type="button"
						className={`ref-send-btn ${awaitingReply ? 'is-stop' : ''}`}
						data-cds="SendButton"
						title={sendTitle}
						aria-label={sendTitle}
						disabled={!awaitingReply && !canSend}
						onClick={() => (awaitingReply ? onAbortFn() : onSendFn())}
					>
						{awaitingReply ? <IconStop className="ref-send-icon" /> : <IconArrowUp className="ref-send-icon" />}
					</button>
				</div>
			</div>
		</div>
	);

	if (slot !== 'bottom' || !showGitBranchRow) {
		return capsule;
	}

	return (
		<div className="ref-composer-stack-with-branch">
			{capsule}
			<ComposerGitBranchRow
				ref={composerGitBranchAnchorRef}
				onBeforeToggleGitBranchPicker={onBeforeToggleGitBranchPicker}
				contextMeter={composerContextMeter}
			/>
		</div>
	);
}
