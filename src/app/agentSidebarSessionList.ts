import type { ThreadInfo } from '../threadTypes';

/** Flat sidebar session: thread + owning workspace path for open/switch. */
export type AgentSidebarSession = {
	id: string;
	thread: ThreadInfo;
	workspacePath: string;
};

export type AgentSidebarPinState = {
	/** Ordered pinned thread ids (optimistic topology). */
	pinnedOrder: string[];
	/** Ordered recent thread ids after manual reorder; unknown ids fall back to updatedAt. */
	recentOrder: string[];
};

export const EMPTY_AGENT_SIDEBAR_PIN_STATE: AgentSidebarPinState = {
	pinnedOrder: [],
	recentOrder: [],
};

/** Flatten workspace-grouped threads into a single session list (dedupe by thread id). */
export function flattenAgentSidebarSessions(
	workspaces: Array<{ path: string; todayThreads: ThreadInfo[]; archivedThreads: ThreadInfo[] }>
): AgentSidebarSession[] {
	const seen = new Set<string>();
	const out: AgentSidebarSession[] = [];
	for (const ws of workspaces) {
		const threads = [...ws.todayThreads, ...ws.archivedThreads];
		for (const thread of threads) {
			if (seen.has(thread.id)) continue;
			seen.add(thread.id);
			out.push({ id: thread.id, thread, workspacePath: ws.path });
		}
	}
	return out;
}

function orderByExplicitThenUpdatedAt(
	sessions: AgentSidebarSession[],
	explicitOrder: string[]
): AgentSidebarSession[] {
	const byId = new Map(sessions.map((s) => [s.id, s]));
	const used = new Set<string>();
	const ordered: AgentSidebarSession[] = [];
	for (const id of explicitOrder) {
		const session = byId.get(id);
		if (!session) continue;
		ordered.push(session);
		used.add(id);
	}
	const rest = sessions
		.filter((s) => !used.has(s.id))
		.sort((a, b) => b.thread.updatedAt - a.thread.updatedAt);
	return [...ordered, ...rest];
}

/** Split flat sessions into Pinned / Recents using CDS pinnedOrder topology. */
export function partitionAgentSidebarSessions(
	sessions: AgentSidebarSession[],
	pinState: AgentSidebarPinState
): { pinned: AgentSidebarSession[]; recents: AgentSidebarSession[] } {
	const pinnedIds = new Set(pinState.pinnedOrder);
	const pinnedSessions = sessions.filter((s) => pinnedIds.has(s.id));
	const recentSessions = sessions.filter((s) => !pinnedIds.has(s.id));
	return {
		pinned: orderByExplicitThenUpdatedAt(pinnedSessions, pinState.pinnedOrder),
		recents: orderByExplicitThenUpdatedAt(recentSessions, pinState.recentOrder),
	};
}

export function togglePinnedId(pinState: AgentSidebarPinState, id: string): AgentSidebarPinState {
	const isPinned = pinState.pinnedOrder.includes(id);
	if (isPinned) {
		return {
			pinnedOrder: pinState.pinnedOrder.filter((x) => x !== id),
			recentOrder: [id, ...pinState.recentOrder.filter((x) => x !== id)],
		};
	}
	return {
		pinnedOrder: [...pinState.pinnedOrder.filter((x) => x !== id), id],
		recentOrder: pinState.recentOrder.filter((x) => x !== id),
	};
}

export type SessionSection = 'pinned' | 'recents';

export type DropPlacement = {
	section: SessionSection;
	/** Index within the target section list (0..length). */
	index: number;
};

/** Move a session within/across Pinned & Recents; cross-section drop pins/unpins. */
export function applySessionDrop(
	pinState: AgentSidebarPinState,
	sessions: AgentSidebarSession[],
	draggedId: string,
	placement: DropPlacement
): AgentSidebarPinState {
	const { pinned, recents } = partitionAgentSidebarSessions(sessions, pinState);
	const fromPinned = pinned.some((s) => s.id === draggedId);
	const sourceList = fromPinned ? pinned : recents;
	const sourceIdx = sourceList.findIndex((s) => s.id === draggedId);
	if (sourceIdx < 0) return pinState;

	const nextPinned = pinned.map((s) => s.id).filter((id) => id !== draggedId);
	const nextRecents = recents.map((s) => s.id).filter((id) => id !== draggedId);

	const targetList = placement.section === 'pinned' ? nextPinned : nextRecents;
	let insertAt = Math.max(0, Math.min(placement.index, targetList.length));

	// Same-section downward drag: account for removal shifting indices.
	if (
		(fromPinned && placement.section === 'pinned') ||
		(!fromPinned && placement.section === 'recents')
	) {
		if (sourceIdx < insertAt) {
			insertAt -= 1;
		}
	}

	targetList.splice(insertAt, 0, draggedId);

	return {
		pinnedOrder: placement.section === 'pinned' ? targetList : nextPinned,
		recentOrder: placement.section === 'recents' ? targetList : nextRecents,
	};
}

/** Alt+ArrowUp / Alt+ArrowDown within the current section. */
export function moveSessionInSection(
	pinState: AgentSidebarPinState,
	sessions: AgentSidebarSession[],
	id: string,
	direction: 'up' | 'down'
): AgentSidebarPinState {
	const { pinned, recents } = partitionAgentSidebarSessions(sessions, pinState);
	const inPinned = pinned.some((s) => s.id === id);
	const list = (inPinned ? pinned : recents).map((s) => s.id);
	const idx = list.indexOf(id);
	if (idx < 0) return pinState;
	const target = direction === 'up' ? idx - 1 : idx + 1;
	if (target < 0 || target >= list.length) return pinState;
	const next = [...list];
	const [moved] = next.splice(idx, 1);
	next.splice(target, 0, moved!);
	if (inPinned) {
		return { ...pinState, pinnedOrder: next };
	}
	return { ...pinState, recentOrder: next };
}

/** Prune pin/recent order entries that no longer exist in the live session set. */
export function pruneAgentSidebarPinState(
	pinState: AgentSidebarPinState,
	liveIds: Iterable<string>
): AgentSidebarPinState {
	const live = new Set(liveIds);
	const pinnedOrder = pinState.pinnedOrder.filter((id) => live.has(id));
	const recentOrder = pinState.recentOrder.filter((id) => live.has(id) && !pinnedOrder.includes(id));
	const samePinned =
		pinnedOrder.length === pinState.pinnedOrder.length &&
		pinnedOrder.every((id, i) => id === pinState.pinnedOrder[i]);
	const sameRecent =
		recentOrder.length === pinState.recentOrder.length &&
		recentOrder.every((id, i) => id === pinState.recentOrder[i]);
	if (samePinned && sameRecent) return pinState;
	return { pinnedOrder, recentOrder };
}
