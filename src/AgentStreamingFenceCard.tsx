import { CdsCodeBlock } from './cds/chat/CodeBlock';

type Props = { lang: string; body: string };

/** Avoid dumping huge streaming bodies into the DOM at once (full text stays in memory). */
const STREAMING_FENCE_MAX_DISPLAY_CHARS = 512 * 1024;

/**
 * Streaming fence: opening ``` arrived, closing ``` has not — CDS CodeBlock shell.
 */
export function AgentStreamingFenceCard({ lang, body }: Props) {
	const displayBody =
		body.length > STREAMING_FENCE_MAX_DISPLAY_CHARS
			? `${body.slice(0, STREAMING_FENCE_MAX_DISPLAY_CHARS)}\n\n…（流式预览仅显示前 ${STREAMING_FENCE_MAX_DISPLAY_CHARS.toLocaleString()} 字符，共 ${body.length.toLocaleString()} 字符）`
			: body;

	return <CdsCodeBlock code={displayBody} language={lang || 'text'} streaming />;
}
