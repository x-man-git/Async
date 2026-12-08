import { describe, expect, it } from 'vitest';
import type { ThreadInfo } from '../threadTypes';
import {
	applySessionDrop,
	flattenAgentSidebarSessions,
	moveSessionInSection,
	partitionAgentSidebarSessions,
	pruneAgentSidebarPinState,
	togglePinnedId,
} from './agentSidebarSessionList';

function thread(id: string, updatedAt: number, title = id): ThreadInfo {
	return {
		id,
		title,
		updatedAt,
		previewCount: 0,
		hasUserMessages: true,
	};
}

describe('agentSidebarSessionList', () => {
	const workspaces = [
		{
			path: '/ws/a',
			todayThreads: [thread('t1', 300), thread('t2', 200)],
			archivedThreads: [thread('t3', 100)],
		},
		{
			path: '/ws/b',
			todayThreads: [thread('t4', 400)],
			archivedThreads: [],
		},
	];

	it('flattens workspace folders into a flat session list', () => {
		const sessions = flattenAgentSidebarSessions(workspaces);
		expect(sessions.map((s) => s.id)).toEqual(['t1', 't2', 't3', 't4']);
		expect(sessions.find((s) => s.id === 't4')?.workspacePath).toBe('/ws/b');
	});

	it('partitions into Pinned / Recents with pinnedOrder topology', () => {
		const sessions = flattenAgentSidebarSessions(workspaces);
		const { pinned, recents } = partitionAgentSidebarSessions(sessions, {
			pinnedOrder: ['t2', 't4'],
			recentOrder: [],
		});
		expect(pinned.map((s) => s.id)).toEqual(['t2', 't4']);
		expect(recents.map((s) => s.id)).toEqual(['t1', 't3']);
	});

	it('honors recentOrder then falls back to updatedAt', () => {
		const sessions = flattenAgentSidebarSessions(workspaces);
		const { recents } = partitionAgentSidebarSessions(sessions, {
			pinnedOrder: [],
			recentOrder: ['t3', 't1'],
		});
		expect(recents.map((s) => s.id)).toEqual(['t3', 't1', 't4', 't2']);
	});

	it('toggles pin and parks unpinned ids at the top of recents', () => {
		const next = togglePinnedId({ pinnedOrder: ['t2'], recentOrder: ['t1'] }, 't2');
		expect(next.pinnedOrder).toEqual([]);
		expect(next.recentOrder).toEqual(['t2', 't1']);
		const pinned = togglePinnedId(next, 't4');
		expect(pinned.pinnedOrder).toEqual(['t4']);
		expect(pinned.recentOrder).toEqual(['t2', 't1']);
	});

	it('pins a recent when dropped into the Pinned section', () => {
		const sessions = flattenAgentSidebarSessions(workspaces);
		const next = applySessionDrop(
			{ pinnedOrder: ['t2'], recentOrder: ['t1', 't3', 't4'] },
			sessions,
			't4',
			{ section: 'pinned', index: 1 }
		);
		expect(next.pinnedOrder).toEqual(['t2', 't4']);
		expect(next.recentOrder).toEqual(['t1', 't3']);
	});

	it('unpins when dropped into Recents', () => {
		const sessions = flattenAgentSidebarSessions(workspaces);
		const next = applySessionDrop(
			{ pinnedOrder: ['t2', 't4'], recentOrder: ['t1'] },
			sessions,
			't2',
			{ section: 'recents', index: 0 }
		);
		expect(next.pinnedOrder).toEqual(['t4']);
		expect(next.recentOrder).toEqual(['t2', 't1', 't3']);
	});

	it('reorders within a section via Alt+Arrow helpers', () => {
		const sessions = flattenAgentSidebarSessions(workspaces);
		const up = moveSessionInSection(
			{ pinnedOrder: ['t2', 't4'], recentOrder: [] },
			sessions,
			't4',
			'up'
		);
		expect(up.pinnedOrder).toEqual(['t4', 't2']);
		const down = moveSessionInSection(up, sessions, 't4', 'down');
		expect(down.pinnedOrder).toEqual(['t2', 't4']);
	});

	it('prunes stale ids from pin state', () => {
		expect(
			pruneAgentSidebarPinState(
				{ pinnedOrder: ['t2', 'gone'], recentOrder: ['t1', 'ghost'] },
				['t1', 't2']
			)
		).toEqual({ pinnedOrder: ['t2'], recentOrder: ['t1'] });
	});
});
