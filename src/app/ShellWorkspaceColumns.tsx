import {
	memo,
	type ComponentProps,
	type ReactNode,
} from 'react';
import { AgentLeftSidebar, type AgentLeftSidebarProps } from '../AgentLeftSidebar';
import { AgentRightSidebar } from '../AgentRightSidebar';
import type { AgentChatPanelProps } from '../AgentChatPanel';
import type { TFunction } from '../i18n';

export type ShellLeftRailGroupProps = {
	leftSidebarOpen: boolean;
	t: TFunction;
	beginResizeLeft: (e: React.MouseEvent) => void;
	resetRailWidths: () => void;
	agentLeftSidebarProps: AgentLeftSidebarProps;
};

/**
 * Agent-only left rail + resize handle. Editor/IDE sidebar mounts were removed.
 */
export const ShellLeftRailGroup = memo(function ShellLeftRailGroup({
	leftSidebarOpen,
	t,
	beginResizeLeft,
	resetRailWidths,
	agentLeftSidebarProps,
}: ShellLeftRailGroupProps) {
	return (
		<div className="ref-shell-left-rail-group" style={{ display: 'contents' }}>
			<aside
				className={`ref-left ${leftSidebarOpen ? '' : 'is-collapsed'} ref-left--agent-layout`}
				aria-label={t('app.projectAndAgent')}
			>
				<AgentLeftSidebar {...agentLeftSidebarProps} />
			</aside>

			<div
				className={`ref-resize-handle ${leftSidebarOpen ? '' : 'is-collapsed'}`}
				role="separator"
				aria-orientation="vertical"
				aria-label={t('app.resizeLeftAria')}
				title={t('app.resizeLeftTitle')}
				onMouseDown={leftSidebarOpen ? beginResizeLeft : undefined}
				onDoubleClick={resetRailWidths}
			/>
		</div>
	);
});

export type ShellCenterRightGroupProps = {
	agentRightSidebarOpen: boolean;
	t: TFunction;
	/** Agent center column (chat). */
	centerMain: ReactNode;
	agentChatPanelProps: Omit<AgentChatPanelProps, 'layout'>;
	agentRightSidebarProps: ComponentProps<typeof AgentRightSidebar>;
	beginResizeRight: (e: React.MouseEvent) => void;
	resetRailWidths: () => void;
};

/**
 * Agent center + right sidebar. Editor chat rail was removed with IDE mode.
 */
export const ShellCenterRightGroup = memo(function ShellCenterRightGroup({
	agentRightSidebarOpen,
	t,
	centerMain,
	agentRightSidebarProps,
	beginResizeRight,
	resetRailWidths,
}: ShellCenterRightGroupProps) {
	return (
		<div className="ref-shell-center-right-group" style={{ display: 'contents' }}>
			{centerMain}

			<div
				className={`ref-resize-handle ${!agentRightSidebarOpen ? 'is-collapsed' : ''}`}
				role="separator"
				aria-orientation="vertical"
				aria-label={t('app.resizeRightAria')}
				title={t('app.resizeRightTitle')}
				onMouseDown={!agentRightSidebarOpen ? undefined : beginResizeRight}
				onDoubleClick={resetRailWidths}
			/>

			<AgentRightSidebar {...agentRightSidebarProps} />
		</div>
	);
});
