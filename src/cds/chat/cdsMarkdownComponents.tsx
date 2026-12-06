/**
 * ReactMarkdown components for CDS editorial prose + CodeBlock fences.
 */
import {
	Children,
	isValidElement,
	type ComponentProps,
	type ReactElement,
	type ReactNode,
} from 'react';
import type ReactMarkdown from 'react-markdown';
import { CdsCodeBlock } from './CodeBlock';

type MarkdownComponents = ComponentProps<typeof ReactMarkdown>['components'];

function hasVisibleMarkdownNode(node: ReactNode): boolean {
	if (node == null || typeof node === 'boolean') {
		return false;
	}
	if (typeof node === 'string') {
		return node.trim().length > 0;
	}
	if (typeof node === 'number') {
		return true;
	}
	if (Array.isArray(node)) {
		return node.some((item) => hasVisibleMarkdownNode(item));
	}
	if (!isValidElement(node)) {
		return false;
	}
	const element = node as ReactElement<{ children?: ReactNode }>;
	if (typeof node.type === 'string' && ['img', 'video', 'audio', 'svg', 'hr'].includes(node.type)) {
		return true;
	}
	return hasVisibleMarkdownNode(element.props.children);
}

function visibleMarkdownChildren(children: ReactNode): ReactNode[] {
	return Children.toArray(children).filter((child) => hasVisibleMarkdownNode(child));
}

function extractText(node: ReactNode): string {
	if (node == null || typeof node === 'boolean') {
		return '';
	}
	if (typeof node === 'string' || typeof node === 'number') {
		return String(node);
	}
	if (Array.isArray(node)) {
		return node.map(extractText).join('');
	}
	if (isValidElement(node)) {
		const el = node as ReactElement<{ children?: ReactNode }>;
		return extractText(el.props.children);
	}
	return '';
}

function languageFromClassName(className: unknown): string {
	if (typeof className !== 'string') {
		return 'text';
	}
	const match = /language-([^\s]+)/.exec(className);
	return match?.[1] ?? 'text';
}

export const cdsMarkdownComponents: MarkdownComponents = {
	ul: ({ children, ...props }) => {
		const items = visibleMarkdownChildren(children);
		if (items.length === 0) {
			return null;
		}
		return <ul {...props}>{items}</ul>;
	},
	ol: ({ children, ...props }) => {
		const items = visibleMarkdownChildren(children);
		if (items.length === 0) {
			return null;
		}
		return <ol {...props}>{items}</ol>;
	},
	li: ({ children, ...props }) => {
		if (!hasVisibleMarkdownNode(children)) {
			return null;
		}
		return <li {...props}>{children}</li>;
	},
	hr: ({ ...props }) => <hr {...props} className="cds-prose-hr" />,
	a: ({ children, href, ...props }) => (
		<a {...props} href={href} className="cds-prose-link">
			{children}
		</a>
	),
	blockquote: ({ children, ...props }) => (
		<blockquote {...props} className="cds-prose-blockquote">
			{children}
		</blockquote>
	),
	code: ({ className, children, ...props }) => {
		const isBlock = typeof className === 'string' && className.includes('language-');
		if (!isBlock) {
			return (
				<code {...props} className="cds-inline-code">
					{children}
				</code>
			);
		}
		const language = languageFromClassName(className);
		const code = extractText(children).replace(/\n$/, '');
		return <CdsCodeBlock code={code} language={language} />;
	},
	// Fenced blocks already render as CdsCodeBlock from `code`; unwrap <pre>.
	pre: ({ children }) => <>{children}</>,
};
