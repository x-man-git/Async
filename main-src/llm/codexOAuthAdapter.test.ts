import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderOAuthAuthRecord } from '../settingsStore.js';
import { runCodexOAuthResponseText } from './codexOAuthAdapter.js';

const mocks = vi.hoisted(() => ({
	electronNetFetch: vi.fn(),
	ensureFreshOAuthAuthForRequest: vi.fn(),
}));

vi.mock('./electronNetFetch.js', () => ({
	electronNetFetch: mocks.electronNetFetch,
}));

vi.mock('./providerOAuthLogin.js', () => ({
	ensureFreshOAuthAuthForRequest: mocks.ensureFreshOAuthAuthForRequest,
}));

function sseResponse(events: Record<string, unknown>[]): Response {
	return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
		status: 200,
		headers: { 'content-type': 'text/event-stream' },
	});
}

function capturedBody(): Record<string, unknown> {
	const init = mocks.electronNetFetch.mock.calls[0]?.[1] as { body?: unknown } | undefined;
	return JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
}

describe('Codex OAuth Responses requests', () => {
	const auth: ProviderOAuthAuthRecord = {
		provider: 'codex',
		accessToken: 'codex-access-token',
		refreshToken: 'codex-refresh-token',
		lastRefreshAt: 0,
		accountId: 'account-id',
	};

	beforeEach(() => {
		mocks.electronNetFetch.mockReset();
		mocks.ensureFreshOAuthAuthForRequest.mockReset();
		mocks.ensureFreshOAuthAuthForRequest.mockImplementation(async (_providerId: string | undefined, inputAuth: ProviderOAuthAuthRecord) => inputAuth);
	});

	it('matches Codex Responses body compatibility on text helper requests', async () => {
		mocks.electronNetFetch.mockResolvedValueOnce(sseResponse([
			{
				type: 'response.completed',
				response: {
					output: [{ content: [{ text: 'ok' }] }],
				},
			},
		]));

		await runCodexOAuthResponseText({
			auth,
			model: 'gpt-5.3-codex',
			instructions: 'Summarize.',
			input: 'hello',
			temperature: 0,
			maxOutputTokens: 100,
		});

		const body = capturedBody();
		expect(body.store).toBe(false);
		expect(body.parallel_tool_calls).toBe(true);
		expect(body.include).toEqual(['reasoning.encrypted_content']);
		expect(body).not.toHaveProperty('temperature');
		expect(body).not.toHaveProperty('max_output_tokens');
	});
});
