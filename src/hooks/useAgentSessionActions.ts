import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { TFunction } from '../i18n';
import type { ChatMessage } from '../threadTypes';
import type { AgentRightSidebarView } from '../agentRightSidebarView';
import type { AgentSessionState } from './useAgentSession';

export type UseAgentSessionActionsParams = {
	shell: NonNullable<Window['asyncShell']> | undefined;
	currentId: string | null;
	currentIdRef: MutableRefObject<string | null>;
	t: TFunction;
	agentRightSidebarOpen: boolean;
	agentRightSidebarView: AgentRightSidebarView;
	setSelectedAgent: (threadId: string, agentId: string | null) => void;
	getAgentSession: (threadId: string | null) => AgentSessionState | null;
	setAgentRightSidebarView: Dispatch<SetStateAction<AgentRightSidebarView>>;
	setAgentRightSidebarOpen: Dispatch<SetStateAction<boolean>>;
	setCurrentId: Dispatch<SetStateAction<string | null>>;
	loadMessages: (
		id: string,
		onLoad?: (
			msgs: ChatMessage[],
			threadId: string,
			extra?: { teamSession?: unknown; agentSession?: unknown }
		) => void
	) => Promise<unknown>;
	onMessagesLoaded: (
		msgs: ChatMessage[],
		threadId: string,
		extra?: { teamSession?: unknown; agentSession?: unknown }
	) => void;
	showTransientToast: (success: boolean, message: string) => void;
};

export type UseAgentSessionActionsResult = {
	onSelectAgentSession: (agentId: string | null) => void;
	onSendAgentInput: (agentId: string, message: string, interrupt: boolean) => Promise<void>;
	onSubmitAgentUserInput: (
		requestId: string,
		answers: Record<string, string>
	) => Promise<void>;
	onWaitAgent: (agentId: string) => Promise<void>;
	onResumeAgent: (agentId: string) => Promise<void>;
	onCloseAgent: (agentId: string) => Promise<void>;
	onOpenAgentTranscript: (absPath: string) => void;
	onSubAgentToastClick: (threadId: string, agentId: string) => Promise<void>;
};

/**
 * Agent 子会话面板的 7 个交互回调（选 / 发消息 / 提交问询 / 等 / 续 / 关 / 打开 transcript / toast 跳转）。
 *
 * 行为与原 App.tsx 完全一致：
 *  - 所有 IPC 失败都通过 `showTransientToast(false, ...)` 反馈，不阻塞 UI；
 *  - `onSubAgentToastClick` 收到非当前线程的 toast 时切换线程并 reload；
 *  - `onWaitAgent` 固定 30s 超时，区分超时与完成两种 toast 文案。
 */
export function useAgentSessionActions(
	params: UseAgentSessionActionsParams
): UseAgentSessionActionsResult {
	const {
		shell,
		currentId,
		currentIdRef,
		agentRightSidebarOpen,
		agentRightSidebarView,
		setSelectedAgent,
		getAgentSession,
		setAgentRightSidebarView,
		setAgentRightSidebarOpen,
		setCurrentId,
		loadMessages,
		onMessagesLoaded,
		showTransientToast,
	} = params;

	const onSelectAgentSession = useCallback(
		(agentId: string | null) => {
			if (!currentId) {
				return;
			}
			if (!agentId) {
				setSelectedAgent(currentId, null);
				if (agentRightSidebarView === 'agents') {
					setAgentRightSidebarOpen(false);
				}
				return;
			}
			const selectedAgentId = getAgentSession(currentId)?.selectedAgentId ?? null;
			if (
				agentRightSidebarOpen &&
				agentRightSidebarView === 'agents' &&
				selectedAgentId === agentId
			) {
				setSelectedAgent(currentId, null);
				setAgentRightSidebarOpen(false);
				return;
			}
			setSelectedAgent(currentId, agentId);
			setAgentRightSidebarView('agents');
			setAgentRightSidebarOpen(true);
		},
		[
			currentId,
			agentRightSidebarOpen,
			agentRightSidebarView,
			getAgentSession,
			setSelectedAgent,
			setAgentRightSidebarView,
			setAgentRightSidebarOpen,
		]
	);

	const onSendAgentInput = useCallback(
		async (_agentId: string, _message: string, _interrupt: boolean) => {
			showTransientToast(
				false,
				'Managed sub-agents from the legacy agent loop were removed. Agent turns now run through Codex.'
			);
		},
		[showTransientToast]
	);

	const onSubmitAgentUserInput = useCallback(
		async (_requestId: string, _answers: Record<string, string>) => {
			showTransientToast(
				false,
				'Legacy request_user_input was removed with the built-in agent loop.'
			);
		},
		[showTransientToast]
	);

	const onWaitAgent = useCallback(
		async (_agentId: string) => {
			showTransientToast(
				false,
				'Managed sub-agents from the legacy agent loop were removed.'
			);
		},
		[showTransientToast]
	);

	const onResumeAgent = useCallback(
		async (_agentId: string) => {
			showTransientToast(
				false,
				'Managed sub-agents from the legacy agent loop were removed.'
			);
		},
		[showTransientToast]
	);

	const onCloseAgent = useCallback(
		async (_agentId: string) => {
			showTransientToast(
				false,
				'Managed sub-agents from the legacy agent loop were removed.'
			);
		},
		[showTransientToast]
	);

	const onOpenAgentTranscript = useCallback(
		(absPath: string) => {
			if (!shell || !absPath.trim()) {
				return;
			}
			void shell.invoke('shell:openDefault', absPath.trim());
		},
		[shell]
	);

	const onSubAgentToastClick = useCallback(
		async (threadId: string, agentId: string) => {
			if (!shell) {
				return;
			}
			if (threadId !== currentIdRef.current) {
				await shell.invoke('threads:select', threadId);
				setCurrentId(threadId);
				await loadMessages(threadId, onMessagesLoaded);
			}
			setSelectedAgent(threadId, agentId);
			setAgentRightSidebarView('agents');
			setAgentRightSidebarOpen(true);
		},
		[
			shell,
			loadMessages,
			onMessagesLoaded,
			setSelectedAgent,
			currentIdRef,
			setCurrentId,
			setAgentRightSidebarView,
			setAgentRightSidebarOpen,
		]
	);

	return {
		onSelectAgentSession,
		onSendAgentInput,
		onSubmitAgentUserInput,
		onWaitAgent,
		onResumeAgent,
		onCloseAgent,
		onOpenAgentTranscript,
		onSubAgentToastClick,
	};
}
