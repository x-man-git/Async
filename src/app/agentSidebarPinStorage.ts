import {
	EMPTY_AGENT_SIDEBAR_PIN_STATE,
	type AgentSidebarPinState,
} from './agentSidebarSessionList';

export const AGENT_SIDEBAR_PIN_STORAGE_KEY = 'async:agent-sidebar-pin-order-v1';

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function readAgentSidebarPinState(): AgentSidebarPinState {
	try {
		if (typeof window === 'undefined') return EMPTY_AGENT_SIDEBAR_PIN_STATE;
		const raw = window.localStorage.getItem(AGENT_SIDEBAR_PIN_STORAGE_KEY);
		if (!raw) return EMPTY_AGENT_SIDEBAR_PIN_STATE;
		const parsed = JSON.parse(raw) as Partial<AgentSidebarPinState>;
		return {
			pinnedOrder: isStringArray(parsed.pinnedOrder) ? parsed.pinnedOrder : [],
			recentOrder: isStringArray(parsed.recentOrder) ? parsed.recentOrder : [],
		};
	} catch {
		return EMPTY_AGENT_SIDEBAR_PIN_STATE;
	}
}

export function writeAgentSidebarPinState(state: AgentSidebarPinState): void {
	try {
		if (typeof window === 'undefined') return;
		window.localStorage.setItem(AGENT_SIDEBAR_PIN_STORAGE_KEY, JSON.stringify(state));
	} catch {
		/* ignore quota / private mode */
	}
}
