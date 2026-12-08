import {
	memo,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
	type RefObject,
} from 'react';
import type { TFunction } from './i18n';
import type { ThreadInfo } from './threadTypes';
import {
	IconExplorer,
	IconPlus,
	IconPlugin,
	IconSearch,
	IconSettings,
	IconSparkles,
	IconTerminal,
	IconNewItem,
} from './icons';
import {
	applySessionDrop,
	flattenAgentSidebarSessions,
	moveSessionInSection,
	partitionAgentSidebarSessions,
	togglePinnedId,
	type AgentSidebarPinState,
	type AgentSidebarSession,
	type SessionSection,
} from './app/agentSidebarSessionList';

export type AgentSidebarWorkspace = {
	path: string;
	name: string;
	parent: string;
	isCurrent: boolean;
	isCollapsed: boolean;
	threadCount: number;
	todayThreads: ThreadInfo[];
	archivedThreads: ThreadInfo[];
};

export type AgentSidebarThreadRenderOptions = {
	isPinned?: boolean;
	onTogglePin?: (e: React.MouseEvent) => void;
	onSessionKeyDown?: (e: React.KeyboardEvent) => void;
	onRowPointerDown?: (e: React.PointerEvent) => void;
	isDragSource?: boolean;
	section?: SessionSection;
};

export type AgentLeftSidebarProps = {
	t: TFunction;
	agentSidebarWorkspaces: AgentSidebarWorkspace[];
	renderThreadItem: (
		thread: ThreadInfo,
		threadListWorkspace: string,
		options?: AgentSidebarThreadRenderOptions
	) => ReactNode;
	pinState: AgentSidebarPinState;
	onPinStateChange: (next: AgentSidebarPinState) => void;
	editingWorkspacePath: string | null;
	editingWorkspaceNameDraft: string;
	workspaceNameInputRef: RefObject<HTMLInputElement | null>;
	onWorkspaceNameDraftChange: (value: string) => void;
	commitWorkspaceAliasEdit: () => void;
	cancelWorkspaceAliasEdit: () => void;
	handleWorkspacePrimaryAction: (path: string) => void;
	workspaceMenuPath: string | null;
	closeWorkspaceMenu: () => void;
	openWorkspaceMenu: (path: string, anchor: HTMLButtonElement) => void;
	onNewThread: () => void;
	onNewThreadForWorkspace: (path: string) => void;
	openWorkspacePicker: () => void;
	openQuickOpen: () => void;
	openPluginSettings: () => void;
	openGeneralSettings: () => void;
	openSkillsSettings?: () => void;
	openUniversalTerminal?: () => void;
};

const DRAG_DEAD_ZONE_PX = 4;

type DragVisualState = {
	id: string;
	title: string;
	x: number;
	y: number;
	width: number;
	active: boolean;
};

type DropRailState = {
	section: SessionSection;
	index: number;
	position: 'before' | 'after';
};

export const AgentLeftSidebar = memo(function AgentLeftSidebar({
	t,
	agentSidebarWorkspaces,
	renderThreadItem,
	pinState,
	onPinStateChange,
	onNewThread,
	openWorkspacePicker,
	openQuickOpen,
	openPluginSettings,
	openGeneralSettings,
	openSkillsSettings,
	openUniversalTerminal,
}: AgentLeftSidebarProps) {
	const sessions = useMemo(
		() => flattenAgentSidebarSessions(agentSidebarWorkspaces),
		[agentSidebarWorkspaces]
	);
	const { pinned, recents } = useMemo(
		() => partitionAgentSidebarSessions(sessions, pinState),
		[sessions, pinState]
	);

	const pointerStartRef = useRef<{ x: number; y: number; id: string } | null>(null);
	const dragActiveRef = useRef(false);
	const [dragVisual, setDragVisual] = useState<DragVisualState | null>(null);
	const [dropRail, setDropRail] = useState<DropRailState | null>(null);
	const dropRailRef = useRef<DropRailState | null>(null);
	const listRef = useRef<HTMLDivElement | null>(null);

	const syncDropRail = useCallback((next: DropRailState | null) => {
		dropRailRef.current = next;
		setDropRail(next);
	}, []);

	const endDrag = useCallback(() => {
		pointerStartRef.current = null;
		dragActiveRef.current = false;
		setDragVisual(null);
		syncDropRail(null);
	}, [syncDropRail]);

	const resolveDropFromPoint = useCallback((clientY: number): DropRailState | null => {
		const root = listRef.current;
		if (!root) return null;
		const rows = Array.from(
			root.querySelectorAll<HTMLElement>('[data-session-row][data-session-id]')
		).filter((row) => row.dataset.sessionId !== '__pinned-empty__');
		const emptyPinned = root.querySelector<HTMLElement>(
			'[data-session-id="__pinned-empty__"]'
		);
		if (emptyPinned) {
			const rect = emptyPinned.getBoundingClientRect();
			if (clientY >= rect.top && clientY <= rect.bottom) {
				return { section: 'pinned', index: 0, position: 'before' };
			}
		}
		if (rows.length === 0) {
			return { section: 'recents', index: 0, position: 'before' };
		}

		for (const row of rows) {
			const rect = row.getBoundingClientRect();
			if (clientY < rect.top || clientY > rect.bottom) continue;
			const section = (row.dataset.sessionSection === 'pinned' ? 'pinned' : 'recents') as SessionSection;
			const index = Number(row.dataset.sessionIndex ?? '0');
			const position = clientY < rect.top + rect.height / 2 ? 'before' : 'after';
			return { section, index, position };
		}

		const last = rows[rows.length - 1]!;
		const first = rows[0]!;
		if (clientY < first.getBoundingClientRect().top) {
			const section = (first.dataset.sessionSection === 'pinned' ? 'pinned' : 'recents') as SessionSection;
			return { section, index: 0, position: 'before' };
		}
		const section = (last.dataset.sessionSection === 'pinned' ? 'pinned' : 'recents') as SessionSection;
		const index = Number(last.dataset.sessionIndex ?? '0');
		return { section, index, position: 'after' };
	}, []);

	const commitDrop = useCallback(
		(draggedId: string, rail: DropRailState | null) => {
			if (!rail) {
				endDrag();
				return;
			}
			const insertIndex = rail.index + (rail.position === 'after' ? 1 : 0);
			const next = applySessionDrop(pinState, sessions, draggedId, {
				section: rail.section,
				index: insertIndex,
			});
			onPinStateChange(next);
			endDrag();
		},
		[endDrag, onPinStateChange, pinState, sessions]
	);

	useEffect(() => {
		if (!dragVisual) return;

		const onMove = (e: PointerEvent) => {
			if (!pointerStartRef.current) return;
			const dx = Math.abs(e.clientX - pointerStartRef.current.x);
			const dy = Math.abs(e.clientY - pointerStartRef.current.y);
			const crossedDeadZone = dx > DRAG_DEAD_ZONE_PX || dy > DRAG_DEAD_ZONE_PX;
			if (crossedDeadZone) {
				dragActiveRef.current = true;
			}
			if (!dragActiveRef.current) return;

			setDragVisual((prev) =>
				prev
					? {
							...prev,
							active: true,
							x: e.clientX,
							y: e.clientY,
						}
					: prev
			);
			syncDropRail(resolveDropFromPoint(e.clientY));
		};

		const onUp = () => {
			const id = pointerStartRef.current?.id;
			const rail = dropRailRef.current;
			if (id && dragActiveRef.current) {
				commitDrop(id, rail);
			} else {
				endDrag();
			}
		};

		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onUp);
		return () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
		};
	}, [commitDrop, dragVisual, endDrag, resolveDropFromPoint, syncDropRail]);

	const beginPointerDrag = useCallback((session: AgentSidebarSession, e: React.PointerEvent) => {
		if (e.button !== 0) return;
		const target = e.target as HTMLElement | null;
		if (target?.closest('button.ref-agent-thread-action, input, a, textarea')) return;
		const row = (e.currentTarget as HTMLElement).closest('[data-session-row]') as HTMLElement | null;
		const width = row?.getBoundingClientRect().width ?? 240;
		pointerStartRef.current = { x: e.clientX, y: e.clientY, id: session.id };
		dragActiveRef.current = false;
		setDragVisual({
			id: session.id,
			title: session.thread.title,
			x: e.clientX,
			y: e.clientY,
			width,
			active: false,
		});
	}, []);

	const onTogglePin = useCallback(
		(id: string, e: React.MouseEvent) => {
			e.stopPropagation();
			onPinStateChange(togglePinnedId(pinState, id));
		},
		[onPinStateChange, pinState]
	);

	const onSessionKeyDown = useCallback(
		(id: string, e: React.KeyboardEvent) => {
			if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
			e.preventDefault();
			e.stopPropagation();
			onPinStateChange(
				moveSessionInSection(pinState, sessions, id, e.key === 'ArrowUp' ? 'up' : 'down')
			);
		},
		[onPinStateChange, pinState, sessions]
	);

	const renderSessionRow = (
		session: AgentSidebarSession,
		section: SessionSection,
		index: number,
		sectionList: AgentSidebarSession[]
	) => {
		const isDragSource = Boolean(dragVisual?.active && dragVisual.id === session.id);
		const showBefore =
			dropRail?.section === section && dropRail.index === index && dropRail.position === 'before';
		const showAfter =
			dropRail?.section === section && dropRail.index === index && dropRail.position === 'after';
		void sectionList;

		return (
			<div
				key={`${section}-${session.id}`}
				className={`ref-agent-session-slot ${isDragSource ? 'is-drag-source' : ''}`}
				data-session-row
				data-session-id={session.id}
				data-session-section={section}
				data-session-index={index}
				data-pin-dragging={isDragSource && section === 'pinned' ? 'true' : undefined}
				data-session-dragging={isDragSource ? 'true' : undefined}
			>
				{showBefore ? <div className="ref-agent-session-drop-rail" aria-hidden /> : null}
				{renderThreadItem(session.thread, session.workspacePath, {
					isPinned: section === 'pinned',
					onTogglePin: (ev) => onTogglePin(session.id, ev),
					onSessionKeyDown: (ev) => onSessionKeyDown(session.id, ev),
					onRowPointerDown: (ev) => beginPointerDrag(session, ev),
					isDragSource,
					section,
				})}
				{showAfter ? (
					<div className="ref-agent-session-drop-rail ref-agent-session-drop-rail--after" aria-hidden />
				) : null}
			</div>
		);
	};

	const hasAnyWorkspace = agentSidebarWorkspaces.length > 0;
	const currentWorkspace = agentSidebarWorkspaces.find((ws) => ws.isCurrent) ?? null;

	return (
		<div className="ref-left-agent-nest">
			<div className="ref-left-scroll">
				<div className="ref-project-block ref-project-block--agent">
					<nav className="ref-agent-nav-list" aria-label={t('app.projectAndAgent')}>
						<button type="button" className="ref-agent-nav-item" onClick={onNewThread}>
							<IconPlus className="ref-agent-nav-item-icon" />
							<span>{t('app.newAgent')}</span>
						</button>
						<button type="button" className="ref-agent-nav-item" onClick={openQuickOpen}>
							<IconSearch className="ref-agent-nav-item-icon" />
							<span>{t('common.search')}</span>
						</button>
						{openSkillsSettings ? (
							<button type="button" className="ref-agent-nav-item" onClick={openSkillsSettings}>
								<IconSparkles className="ref-agent-nav-item-icon" />
								<span>{t('app.skills')}</span>
							</button>
						) : null}
						<button type="button" className="ref-agent-nav-item" onClick={openPluginSettings}>
							<IconPlugin className="ref-agent-nav-item-icon" />
							<span>{t('settings.nav.plugins')}</span>
						</button>
						{openUniversalTerminal ? (
							<button type="button" className="ref-agent-nav-item" onClick={openUniversalTerminal}>
								<IconTerminal className="ref-agent-nav-item-icon" />
								<span>{t('app.universalTerminal')}</span>
							</button>
						) : null}
					</nav>

					{!hasAnyWorkspace ? (
						<div className="ref-agent-empty-workspace" role="status">
							<span className="ref-agent-empty-workspace-icon" aria-hidden>
								<IconExplorer />
							</span>
							<div className="ref-agent-empty-workspace-copy">
								<span className="ref-agent-empty-workspace-title">{t('app.openWorkspace')}</span>
								<p className="ref-agent-empty-workspace-body">{t('app.explorerPlaceholder')}</p>
							</div>
							<button
								type="button"
								className="ref-agent-empty-workspace-btn"
								onClick={openWorkspacePicker}
							>
								<IconExplorer />
								<span>{t('app.openWorkspace')}</span>
							</button>
						</div>
					) : (
						<div className="ref-agent-session-stack" ref={listRef}>
							{currentWorkspace ? (
								<div className="ref-agent-session-workspace-bar">
									<button
										type="button"
										className="ref-agent-session-workspace-chip"
										title={currentWorkspace.path}
										onClick={() => openWorkspacePicker()}
									>
										<IconExplorer className="ref-agent-session-workspace-chip-icon" />
										<span className="ref-agent-session-workspace-chip-label">
											{currentWorkspace.name}
										</span>
									</button>
									<button
										type="button"
										className="ref-agent-sidebar-icon-btn"
										title={t('app.newAgent')}
										aria-label={t('app.newAgent')}
										onClick={onNewThread}
									>
										<IconNewItem />
									</button>
								</div>
							) : null}

							<section className="ref-agent-session-section" aria-label={t('app.sidebarPinned')}>
								<div className="ref-agent-session-section-head">
									<span className="ref-agent-session-section-title">{t('app.sidebarPinned')}</span>
								</div>
								{pinned.length > 0 ? (
									<div className="ref-agent-thread-list" role="list">
										{pinned.map((session, index) =>
											renderSessionRow(session, 'pinned', index, pinned)
										)}
									</div>
								) : (
									<div
										className="ref-agent-session-empty-drop"
										data-session-row
										data-session-id="__pinned-empty__"
										data-session-section="pinned"
										data-session-index="0"
										aria-hidden
									>
										{dropRail?.section === 'pinned' ? (
											<div className="ref-agent-session-drop-rail" />
										) : null}
									</div>
								)}
							</section>

							<section className="ref-agent-session-section" aria-label={t('app.sidebarRecents')}>
								<div className="ref-agent-session-section-head">
									<span className="ref-agent-session-section-title">{t('app.sidebarRecents')}</span>
								</div>
								{recents.length > 0 ? (
									<div className="ref-agent-thread-list" role="list">
										{recents.map((session, index) =>
											renderSessionRow(session, 'recents', index, recents)
										)}
									</div>
								) : (
									<div className="ref-agent-workspace-empty">{t('app.noThreads')}</div>
								)}
							</section>
						</div>
					)}
				</div>
			</div>
			<div className="ref-left-footer ref-left-footer--agent">
				<button type="button" className="ref-agent-settings-link" onClick={openGeneralSettings}>
					<IconSettings className="ref-agent-settings-link-icon" />
					<span>{t('app.settings')}</span>
				</button>
			</div>

			{dragVisual?.active ? (
				<div
					className="ref-agent-session-drag-ghost"
					style={{
						width: dragVisual.width,
						transform: `translate(${dragVisual.x + 12}px, ${dragVisual.y - 14}px) rotate(-1.5deg)`,
					}}
					aria-hidden
				>
					<span className="ref-agent-session-drag-ghost-title">{dragVisual.title}</span>
					<span className="ref-agent-session-drag-ghost-grip" aria-hidden>
						···
					</span>
				</div>
			) : null}
		</div>
	);
});
