import { describe, expect, it } from 'vitest';

import { isJsonRpcNotification, isJsonRpcResponse } from './appServerProtocol.js';
import { parseAppServerLine } from './appServerClient.js';

describe('Codex App Server JSONL framing', () => {
	it('parses success responses', () => {
		const msg = parseAppServerLine('{"id":1,"result":{"thread":{"id":"thr_1"}}}');
		expect(isJsonRpcResponse(msg)).toBe(true);
		expect(msg).toMatchObject({ id: 1, result: { thread: { id: 'thr_1' } } });
	});

	it('parses notifications without id', () => {
		const msg = parseAppServerLine('{"method":"turn/started","params":{"turn":{"id":"turn_1"}}}');
		expect(isJsonRpcNotification(msg)).toBe(true);
		expect(isJsonRpcResponse(msg)).toBe(false);
	});

	it('parses server requests with id + method', () => {
		const msg = parseAppServerLine(
			'{"id":9,"method":"item/commandExecution/requestApproval","params":{"command":"ls"}}'
		) as { id: number; method: string };
		expect(msg.id).toBe(9);
		expect(msg.method).toBe('item/commandExecution/requestApproval');
		expect(isJsonRpcNotification(msg)).toBe(false);
	});
});
