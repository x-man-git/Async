/**
 * CDS CodeBlock adapted for Async (no Tailwind-only examples).
 * Spec: 12px radius, #0d0d0c shell, ~36px header, 2.5s Copied decay, warm Shiki theme.
 */
import { memo, useCallback, useEffect, useState } from 'react';
import { readDomColorScheme } from '../../colorMode';
import { highlightCdsChatCode } from './cdsCodeHighlighter';
import { CDS_CODE_BG } from './cdsWarmShikiTheme';

export type CdsCodeBlockProps = {
	code: string;
	language?: string;
	filename?: string;
	showLineNumbers?: boolean;
	streaming?: boolean;
	className?: string;
};

const COPY_DECAY_MS = 2500;

export const CdsCodeBlock = memo(function CdsCodeBlock({
	code,
	language = 'text',
	filename,
	/* CDS CodeBlock shows a tight line-num gutter by default. */
	showLineNumbers = true,
	streaming = false,
	className = '',
}: CdsCodeBlockProps) {
	const [copied, setCopied] = useState(false);
	const [highlightedHtml, setHighlightedHtml] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		const scheme = readDomColorScheme();
		void highlightCdsChatCode(code, language, scheme)
			.then((html) => {
				if (!cancelled) {
					setHighlightedHtml(html);
				}
			})
			.catch(() => {
				if (!cancelled) {
					setHighlightedHtml(null);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [code, language]);

	const handleCopy = useCallback(() => {
		void navigator.clipboard.writeText(code).then(() => {
			setCopied(true);
			window.setTimeout(() => setCopied(false), COPY_DECAY_MS);
		});
	}, [code]);

	const lines = code.replace(/\n$/, '').split('\n');
	const langLabel = (language || 'text').toLowerCase();

	return (
		<div
			data-cds="CodeBlock"
			className={`cds-code-block${streaming ? ' is-streaming' : ''}${className ? ` ${className}` : ''}`}
			style={{ background: CDS_CODE_BG }}
			role={streaming ? 'status' : undefined}
			aria-busy={streaming || undefined}
			aria-live={streaming ? 'polite' : undefined}
		>
			<div className="cds-code-block-header">
				<div className="cds-code-block-header-left">
					<span className="cds-code-block-glyph" aria-hidden>
						{'</>'}
					</span>
					<span className="cds-code-block-lang">{langLabel}</span>
					{filename ? (
						<>
							<span className="cds-code-block-sep" aria-hidden>
								•
							</span>
							<span className="cds-code-block-filename">{filename}</span>
						</>
					) : null}
				</div>
				<button
					type="button"
					className="cds-code-block-copy"
					onClick={handleCopy}
					aria-label="Copy code"
				>
					{copied ? (
						<span className="cds-code-block-copied">
							<span aria-hidden>✓</span>
							<span>Copied!</span>
						</span>
					) : (
						<span className="cds-code-block-copy-idle">
							<span aria-hidden>⧉</span>
							<span>Copy code</span>
						</span>
					)}
				</button>
			</div>
			<div className="cds-code-block-body">
				{highlightedHtml ? (
					<div
						className={`cds-code-block-shiki${showLineNumbers ? ' has-line-nums' : ''}`}
						dangerouslySetInnerHTML={{ __html: highlightedHtml }}
					/>
				) : showLineNumbers ? (
					<table className="cds-code-block-lines">
						<tbody>
							{lines.map((line, idx) => (
								<tr key={idx}>
									<td className="cds-code-block-line-num tabular-nums">{idx + 1}</td>
									<td className="cds-code-block-line-text">
										<pre>{line.length === 0 ? ' ' : line}</pre>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<pre className="cds-code-block-plain">
						<code>{code}</code>
					</pre>
				)}
			</div>
		</div>
	);
});
