import { useCallback, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react';
import {
	CREATE_SKILL_SLUG,
	newSegmentId,
	type ComposerSegment,
} from '../composerSegments';
import { planExecutedKey } from '../planExecutedKey';
import { toPlanMd, type ParsedPlan, type PlanQuestion } from '../planParser';
import type { TFunction } from '../i18n';
import type { TurnTokenUsage } from '../ipcTypes';
import type { ChatPlanExecutePayload } from '../ipcTypes';
import type { ComposerMode } from '../ComposerPlusMenu';
import type { ShellLayoutMode } from '../app/shellLayoutStorage';
import type { AgentUserInputRequest } from '../agentSessionTypes';
import type { AgentRightSidebarView } from '../agentRightSidebarView';

/** 与 App.tsx 内 onSendRef 的局部 OnSendOptions 等价（保持搬运后行为一致） */
type OnSendOptions = {
	threadId?: string;
	modeOverride?: ComposerMode;
	modelIdOverride?: string;
	planExecute?: ChatPlanExecutePayload;
	planBuildPathKey?: string;
};

export type UsePlanWizardActionsParams = {
	shell: NonNullable<Window['asyncShell']> | undefined;
	t: TFunction;
	workspace: string | null;
	currentIdRef: MutableRefObject<string | null>;
	awaitingReply: boolean;
	layoutMode: ShellLayoutMode;
	agentRightSidebarView: AgentRightSidebarView;

	// plan question state
	planQuestion: PlanQuestion | null;
	planQuestionRequestId: string | null;
	setPlanQuestion: Dispatch<SetStateAction<PlanQuestion | null>>;
	setPlanQuestionRequestId: Dispatch<SetStateAction<string | null>>;
	recordPlanQuestionDismissed: () => void;

	// plan file/exec
	planFilePath: string | null;
	planFileRelPath: string | null;
	executedPlanKeys: string[];
	setParsedPlan: Dispatch<SetStateAction<ParsedPlan | null>>;
	setPlanFilePath: Dispatch<SetStateAction<string | null>>;
	setPlanFileRelPath: Dispatch<SetStateAction<string | null>>;
	setEditorPlanReviewDismissed: Dispatch<SetStateAction<boolean>>;
	getLatestAgentPlan: () => ParsedPlan | null;

	// root userInput
	rootUserInputRequestsByThread: Record<string, AgentUserInputRequest>;
	clearRootUserInputRequest: (threadId?: string | null) => void;

	// composer + sidebar
	setAgentRightSidebarView: Dispatch<SetStateAction<AgentRightSidebarView>>;
	setAgentRightSidebarOpen: Dispatch<SetStateAction<boolean>>;
	setComposerModePersist: (mode: ComposerMode) => void;
	setComposerSegments: Dispatch<SetStateAction<ComposerSegment[]>>;
	setInlineResendSegments: Dispatch<SetStateAction<ComposerSegment[]>>;
	setResendFromUserIndex: Dispatch<SetStateAction<number | null>>;

	// thread/streaming reset (used by skill creator)
	closeSettingsPage: () => Promise<void>;
	refreshThreads: () => void | Promise<unknown>;
	loadMessages: (id: string) => Promise<unknown>;
	setCurrentId: Dispatch<SetStateAction<string | null>>;
	setLastTurnUsage: Dispatch<SetStateAction<TurnTokenUsage | null>>;
	setAwaitingReply: Dispatch<SetStateAction<boolean>>;
	setStreamingThreadId: Dispatch<SetStateAction<string | null>>;
	setStreaming: Dispatch<SetStateAction<string>>;
	setStreamingThinking: Dispatch<SetStateAction<string>>;
	clearStreamingToolPreviewNow: () => void;
	streamStartedAtRef: MutableRefObject<number | null>;
	firstTokenAtRef: MutableRefObject<number | null>;
	composerRichBottomRef: RefObject<HTMLDivElement | null>;
	composerRichHeroRef: RefObject<HTMLDivElement | null>;

	// transient toast
	showTransientToast: (success: boolean, message: string) => void;

	// chain to send pipeline
	onSend: (textOverride?: string, opts?: OnSendOptions) => Promise<void>;
};

export type UsePlanWizardActionsResult = {
	getCurrentPlanQuestionState: () => { question: PlanQuestion | null; requestId: string | null };
	formatPlanQuestionReply: (answer: string) => string;
	onPlanQuestionSubmit: (answer: string) => void;
	onPlanQuestionSkip: () => void;
	getCurrentUserInputRequest: () => AgentUserInputRequest | null;
	onUserInputSubmit: (answers: Record<string, string>) => Promise<void>;
	onPlanBuild: (modelId: string) => void;
	onPlanReviewClose: () => void;
	startSkillCreatorFlow: () => Promise<void>;
};

/**
 * Plan / userInput / Skill Creator 三组相关动作。
 *
 * Plan / userInput / Skill Creator actions (team mode removed).
 */
export function usePlanWizardActions(
	params: UsePlanWizardActionsParams
): UsePlanWizardActionsResult {
	const {
		shell,
		t,
		workspace,
		currentIdRef,
		awaitingReply,
		layoutMode,
		agentRightSidebarView,
		planQuestion,
		planQuestionRequestId,
		setPlanQuestion,
		setPlanQuestionRequestId,
		recordPlanQuestionDismissed,
		planFilePath,
		planFileRelPath,
		executedPlanKeys,
		setParsedPlan,
		setPlanFilePath,
		setPlanFileRelPath,
		setEditorPlanReviewDismissed,
		getLatestAgentPlan,
		rootUserInputRequestsByThread,
		clearRootUserInputRequest,
		setAgentRightSidebarView,
		setAgentRightSidebarOpen,
		setComposerModePersist,
		setComposerSegments,
		setInlineResendSegments,
		setResendFromUserIndex,
		closeSettingsPage,
		refreshThreads,
		loadMessages,
		setCurrentId,
		setLastTurnUsage,
		setAwaitingReply,
		setStreamingThreadId,
		setStreaming,
		setStreamingThinking,
		clearStreamingToolPreviewNow,
		streamStartedAtRef,
		firstTokenAtRef,
		composerRichBottomRef,
		composerRichHeroRef,
		showTransientToast,
		onSend,
	} = params;

	const getCurrentPlanQuestionState = useCallback(() => {
		return {
			question: planQuestion,
			requestId: planQuestionRequestId,
		};
	}, [planQuestion, planQuestionRequestId]);

	const formatPlanQuestionReply = useCallback(
		(answer: string) => {
			const questionText = getCurrentPlanQuestionState().question?.text?.trim();
			const normalizedAnswer = answer.trim();
			if (!questionText) {
				return `我选择：${normalizedAnswer}`;
			}
			return [
				'[PLAN QUESTION]',
				questionText,
				'',
				'[USER ANSWER]',
				normalizedAnswer,
			].join('\n');
		},
		[getCurrentPlanQuestionState]
	);

	const onPlanQuestionSubmit = useCallback(
		(answer: string) => {
			const reply = formatPlanQuestionReply(answer);
			setPlanQuestion(null);
			setPlanQuestionRequestId(null);
			// Plan mode runs through Codex; legacy ask_plan_question IPC is gone.
			void onSend(reply);
		},
		[
			formatPlanQuestionReply,
			setPlanQuestion,
			setPlanQuestionRequestId,
			onSend,
		]
	);

	const onPlanQuestionSkip = useCallback(() => {
		recordPlanQuestionDismissed();
		const skipText = t('plan.q.skipUserMessage');
		setPlanQuestion(null);
		setPlanQuestionRequestId(null);
		void onSend(skipText);
	}, [
		t,
		onSend,
		recordPlanQuestionDismissed,
		setPlanQuestion,
		setPlanQuestionRequestId,
	]);

	const getCurrentUserInputRequest = useCallback(() => {
		const threadId = currentIdRef.current;
		if (!threadId) {
			return null;
		}
		return rootUserInputRequestsByThread[threadId] ?? null;
	}, [currentIdRef, rootUserInputRequestsByThread]);

	const onUserInputSubmit = useCallback(
		async (_answers: Record<string, string>) => {
			const threadId = currentIdRef.current;
			const request = getCurrentUserInputRequest();
			if (!threadId || !request?.requestId) {
				return;
			}
			clearRootUserInputRequest(threadId);
			showTransientToast(
				false,
				'Legacy request_user_input was removed; plan/agent turns now use Codex.'
			);
		},
		[
			clearRootUserInputRequest,
			currentIdRef,
			getCurrentUserInputRequest,
			showTransientToast,
		]
	);

	const onPlanBuild = useCallback(
		(modelId: string) => {
			if (awaitingReply) {
				return;
			}
			const planToBuild = getLatestAgentPlan();
			if (!planToBuild || !shell || !modelId.trim()) {
				return;
			}
			const threadId = currentIdRef.current;
			if (!threadId) {
				return;
			}
			const pbKeyEarly = planExecutedKey(workspace, planFileRelPath, planFilePath);
			if (pbKeyEarly && executedPlanKeys.includes(pbKeyEarly)) {
				return;
			}
			const planExecute: ChatPlanExecutePayload = {
				fromAbsPath: planFilePath ?? undefined,
				inlineMarkdown: toPlanMd(planToBuild),
				planTitle: planToBuild.name,
			};
			setPlanQuestion(null);
			setPlanQuestionRequestId(null);
			setAgentRightSidebarView('plan');
			setAgentRightSidebarOpen(true);
			setComposerModePersist('agent');
			setComposerSegments([{ id: newSegmentId(), kind: 'text', text: '' }]);
			void onSend(t('plan.review.executeUserBubble'), {
				modeOverride: 'agent',
				modelIdOverride: modelId,
				planExecute,
				planBuildPathKey: pbKeyEarly || undefined,
			});
		},
		[
			getLatestAgentPlan,
			planFilePath,
			planFileRelPath,
			workspace,
			executedPlanKeys,
			shell,
			awaitingReply,
			setComposerModePersist,
			t,
			currentIdRef,
			setPlanQuestion,
			setPlanQuestionRequestId,
			setAgentRightSidebarView,
			setAgentRightSidebarOpen,
			setComposerSegments,
			onSend,
		]
	);

	const onPlanReviewClose = useCallback(() => {
		if (layoutMode === 'agent' && agentRightSidebarView === 'plan') {
			setParsedPlan(null);
			setPlanFilePath(null);
			setPlanFileRelPath(null);
			setAgentRightSidebarOpen(false);
			setAgentRightSidebarView('git');
			return;
		}
		setEditorPlanReviewDismissed(true);
	}, [
		layoutMode,
		agentRightSidebarView,
		setParsedPlan,
		setPlanFilePath,
		setPlanFileRelPath,
		setAgentRightSidebarOpen,
		setAgentRightSidebarView,
		setEditorPlanReviewDismissed,
	]);

	const startSkillCreatorFlow = useCallback(async () => {
		await closeSettingsPage();
		if (!shell) {
			return;
		}
		const r = (await shell.invoke('threads:create')) as { id: string };
		const threadId = r.id;
		await refreshThreads();
		await shell.invoke('threads:select', threadId);
		setCurrentId(threadId);
		setLastTurnUsage(null);
		setAwaitingReply(false);
		setStreamingThreadId(null);
		setStreaming('');
		setStreamingThinking('');
		clearStreamingToolPreviewNow();
		streamStartedAtRef.current = null;
		firstTokenAtRef.current = null;
		await loadMessages(threadId);
		setComposerSegments([
			{ id: newSegmentId(), kind: 'command', command: CREATE_SKILL_SLUG },
			{ id: newSegmentId(), kind: 'text', text: '' },
		]);
		setInlineResendSegments([]);
		setResendFromUserIndex(null);
		const title = t('agentSettings.skillCreatorThreadTitle');
		const rr = (await shell.invoke('threads:rename', threadId, title)) as { ok?: boolean };
		if (rr?.ok) {
			await refreshThreads();
		}
		queueMicrotask(() => {
			if (composerRichBottomRef.current) {
				composerRichBottomRef.current.focus();
			} else {
				composerRichHeroRef.current?.focus();
			}
		});
	}, [
		closeSettingsPage,
		shell,
		t,
		refreshThreads,
		loadMessages,
		clearStreamingToolPreviewNow,
		setCurrentId,
		setLastTurnUsage,
		setAwaitingReply,
		setStreamingThreadId,
		setStreaming,
		setStreamingThinking,
		streamStartedAtRef,
		firstTokenAtRef,
		setComposerSegments,
		setInlineResendSegments,
		setResendFromUserIndex,
		composerRichBottomRef,
		composerRichHeroRef,
	]);

	return {
		getCurrentPlanQuestionState,
		formatPlanQuestionReply,
		onPlanQuestionSubmit,
		onPlanQuestionSkip,
		getCurrentUserInputRequest,
		onUserInputSubmit,
		onPlanBuild,
		onPlanReviewClose,
		startSkillCreatorFlow,
	};
}
