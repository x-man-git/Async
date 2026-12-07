/**
 * Thinking row inside AgentPreflightShell — CDS ThinkingAccordion (inline).
 */
import { memo, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ThinkingAccordion } from './cds/chat/ThinkingAccordion';
import { cdsMarkdownComponents } from './cds/chat/cdsMarkdownComponents';

type Phase = 'thinking' | 'streaming' | 'done';

type Props = {
	phase: Phase;
	elapsedSeconds: number;
	chunks?: Array<{ id: string; text: string }>;
	streamingThinking?: string;
};

export const PreflightThinkingItem = memo(function PreflightThinkingItem({
	phase,
	elapsedSeconds,
	chunks,
	streamingThinking = '',
}: Props) {
	const renderChunks = useMemo(() => {
		if (Array.isArray(chunks) && chunks.length > 0) {
			return chunks.filter((c) => c.text.trim().length > 0);
		}
		if (!streamingThinking.trim()) return [] as Array<{ id: string; text: string }>;
		return [{ id: 'fallback-thinking', text: streamingThinking }];
	}, [chunks, streamingThinking]);

	const reasoningBody = useMemo(
		() => renderChunks.map((c) => c.text).join('\n\n'),
		[renderChunks]
	);
	const hasBody = reasoningBody.trim().length > 0;
	/* Live only while still thinking — once answer prose streams (phase=streaming), settle. */
	const isLive = phase === 'thinking';

	if (!hasBody && !isLive) {
		return null;
	}

	return (
		<ThinkingAccordion
			variant="inline"
			isThinkingLive={isLive}
			elapsedSeconds={elapsedSeconds}
			thoughtText={reasoningBody}
			defaultCollapsed={!isLive}
		>
			{hasBody ? (
				<div className="cds-prose cds-thinking-md">
					<ReactMarkdown remarkPlugins={[remarkGfm]} components={cdsMarkdownComponents}>
						{reasoningBody}
					</ReactMarkdown>
				</div>
			) : null}
		</ThinkingAccordion>
	);
});
