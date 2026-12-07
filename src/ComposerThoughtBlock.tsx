/**
 * All-mode thinking block — CDS ThinkingAccordion with auto-collapse when
 * tool/file outcomes follow (unless the user toggled manually).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { TurnTokenUsage } from './ipcTypes';
import { useI18n } from './i18n';
import { ThinkingAccordion } from './cds/chat/ThinkingAccordion';
import { cdsMarkdownComponents } from './cds/chat/cdsMarkdownComponents';

type Phase = 'thinking' | 'streaming' | 'done';

type Props = {
	phase: Phase;
	elapsedSeconds: number;
	defaultOpen?: boolean;
	streamingThinking?: string;
	chunks?: Array<{ id: string; text: string }>;
	tokenUsage?: TurnTokenUsage | null;
	followingToolLikeWork?: boolean;
};

export function ComposerThoughtBlock({
	phase,
	elapsedSeconds,
	defaultOpen,
	streamingThinking = '',
	chunks,
	tokenUsage,
	followingToolLikeWork = false,
}: Props) {
	const { t } = useI18n();
	const renderChunks = useMemo(() => {
		if (Array.isArray(chunks) && chunks.length > 0) {
			return chunks.filter((chunk) => chunk.text.trim().length > 0);
		}
		if (!streamingThinking.trim()) {
			return [] as Array<{ id: string; text: string }>;
		}
		return [{ id: 'fallback-thinking', text: streamingThinking }];
	}, [chunks, streamingThinking]);
	const reasoningBody = useMemo(() => renderChunks.map((chunk) => chunk.text).join('\n\n'), [renderChunks]);
	const hasBody = reasoningBody.trim().length > 0;
	/* Settle when answer text has started (phase=streaming) or the turn is done. */
	const isLive = phase === 'thinking';

	const [preferCollapsed, setPreferCollapsed] = useState(Boolean(followingToolLikeWork) && !defaultOpen);
	const userToggledRef = useRef(false);

	useEffect(() => {
		if (!followingToolLikeWork || userToggledRef.current) {
			return;
		}
		setPreferCollapsed(true);
	}, [followingToolLikeWork]);

	if (!hasBody && !isLive) {
		return null;
	}

	return (
		<div
			className="cds-thought-host"
			onClickCapture={() => {
				userToggledRef.current = true;
			}}
		>
			<ThinkingAccordion
				isThinkingLive={isLive}
				elapsedSeconds={elapsedSeconds}
				preferCollapsed={preferCollapsed}
				defaultCollapsed={!defaultOpen}
				thoughtText={reasoningBody}
			>
				{hasBody ? (
					<div className="cds-prose cds-thinking-md">
						<ReactMarkdown remarkPlugins={[remarkGfm]} components={cdsMarkdownComponents}>
							{reasoningBody}
						</ReactMarkdown>
					</div>
				) : null}
				{phase === 'done' && tokenUsage && (tokenUsage.inputTokens || tokenUsage.outputTokens) ? (
					<div className="cds-thinking-usage tabular-nums">
						{t('usage.tokens', {
							input: (tokenUsage.inputTokens ?? 0).toLocaleString(),
							output: (tokenUsage.outputTokens ?? 0).toLocaleString(),
						})}
					</div>
				) : null}
			</ThinkingAccordion>
		</div>
	);
}
