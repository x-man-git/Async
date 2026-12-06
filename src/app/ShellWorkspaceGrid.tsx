import { memo } from 'react';
import {
	ShellLeftRailGroup,
	ShellCenterRightGroup,
	type ShellLeftRailGroupProps,
	type ShellCenterRightGroupProps,
} from './ShellWorkspaceColumns';
import { AGENT_RESIZE_HANDLE_PX } from './shellLayoutStorage';

export type ShellWorkspaceGridProps = {
	leftSidebarOpen: boolean;
	agentRightSidebarOpen: boolean;
	railWidths: { left: number; right: number };
	leftRail: ShellLeftRailGroupProps;
	centerRight: ShellCenterRightGroupProps;
};

/**
 * Agent-only workspace body grid (no Monaco/IDE editor layout).
 */
export const ShellWorkspaceGrid = memo(function ShellWorkspaceGrid({
	leftSidebarOpen,
	agentRightSidebarOpen,
	railWidths,
	leftRail,
	centerRight,
}: ShellWorkspaceGridProps) {
	const handlePx = AGENT_RESIZE_HANDLE_PX;

	return (
		<div
			className="ref-body ref-body--agent-shell"
			style={{
				gridTemplateColumns: !agentRightSidebarOpen
					? `${leftSidebarOpen ? railWidths.left : 0}px ${leftSidebarOpen ? handlePx : 0}px minmax(0, 1fr) 0px 0px`
					: `${leftSidebarOpen ? railWidths.left : 0}px ${leftSidebarOpen ? handlePx : 0}px minmax(0, 1fr) ${handlePx}px ${railWidths.right}px`,
			}}
		>
			<ShellLeftRailGroup {...leftRail} />
			<ShellCenterRightGroup {...centerRight} />
		</div>
	);
});
