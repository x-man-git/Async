/**
 * Minimal Codex App Server JSON-RPC types used by Async's host.
 * Full schemas can later be generated via:
 *   `codex app-server generate-ts --out ./schemas`
 *
 * Wire format: newline-delimited JSON without the `"jsonrpc":"2.0"` field.
 */

export type JsonRpcId = number | string;

export type JsonRpcRequest = {
	id: JsonRpcId;
	method: string;
	params?: unknown;
};

export type JsonRpcNotification = {
	method: string;
	params?: unknown;
};

export type JsonRpcSuccess = {
	id: JsonRpcId;
	result: unknown;
};

export type JsonRpcErrorBody = {
	code: number;
	message: string;
	data?: unknown;
};

export type JsonRpcFailure = {
	id: JsonRpcId;
	error: JsonRpcErrorBody;
};

export type JsonRpcMessage = JsonRpcRequest | JsonRpcNotification | JsonRpcSuccess | JsonRpcFailure;

export function isJsonRpcResponse(msg: unknown): msg is JsonRpcSuccess | JsonRpcFailure {
	return !!msg && typeof msg === 'object' && 'id' in msg && ('result' in msg || 'error' in msg);
}

export function isJsonRpcNotification(msg: unknown): msg is JsonRpcNotification {
	return (
		!!msg &&
		typeof msg === 'object' &&
		'method' in msg &&
		typeof (msg as { method: unknown }).method === 'string' &&
		!('id' in msg)
	);
}

export type CodexAccountAuthMode = 'apikey' | 'chatgpt' | string;

export type CodexAccountSnapshot = {
	authMode?: CodexAccountAuthMode | null;
	email?: string | null;
	[key: string]: unknown;
};

export type CodexInitializeResult = {
	userAgent?: string;
	[key: string]: unknown;
};

export type CodexThreadRef = {
	id: string;
	[key: string]: unknown;
};

export type CodexTurnRef = {
	id: string;
	[key: string]: unknown;
};

/**
 * Codex app-server turn input items as typed in this repo.
 *
 * The installed Codex protocol surface used by Async only accepts `text`
 * items today — there is no `localImage` / `image` input item in
 * `CodexTurnStartParams`. Image attachments are therefore sent as `@relPath`
 * context in the text payload (see `deriveContentFromParts` / chatRuntime).
 * Multimodal `image_url` resolution lives on the legacy LLM path
 * (`main-src/llm/sendResolved.ts`), not the Codex chat path.
 */
export type CodexTextInputItem = {
	type: 'text';
	text: string;
};

export type CodexTurnStartParams = {
	threadId: string;
	input: CodexTextInputItem[];
	cwd?: string;
	approvalPolicy?: string;
	sandboxPolicy?: unknown;
	model?: string;
};
