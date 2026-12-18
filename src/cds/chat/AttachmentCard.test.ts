import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AttachmentCard } from './AttachmentCard';

describe('AttachmentCard', () => {
	it('renders chip layout with MessageAttachmentsFile and mid-truncated name', () => {
		const html = renderToStaticMarkup(
			React.createElement(AttachmentCard, {
				path: 'docs/system-spec.pdf',
				sizeBytes: 182 * 1024,
				layout: 'chip',
				onRemove: vi.fn(),
			})
		);
		expect(html).toContain('data-cds="MessageAttachmentsFile"');
		expect(html).toContain('data-layout="chip"');
		expect(html).toContain('PDF');
		expect(html).toContain('data-cds-attachment-remove');
		expect(html).toContain('tabular-nums');
	});

	it('renders tile with image thumbnail and floating remove', () => {
		const html = renderToStaticMarkup(
			React.createElement(AttachmentCard, {
				id: 'img1',
				path: 'dashboard-mockup.png',
				sizeBytes: 47 * 1024,
				layout: 'tile',
				thumbnailUrl: 'data:image/png;base64,aaa',
				onRemove: vi.fn(),
			})
		);
		expect(html).toContain('data-layout="tile"');
		expect(html).toContain('cds-attachment-tile-media');
		expect(html).toContain('cds-attachment-tile-img');
		expect(html).toContain('data:image/png;base64,aaa');
		expect(html).toContain('data-cds-attachment-remove');
	});

	it('renders message layout with inline audio controls', () => {
		const html = renderToStaticMarkup(
			React.createElement(AttachmentCard, {
				path: 'voice-note.mp3',
				sizeBytes: 12000,
				layout: 'message',
				audioUrl: 'data:audio/mpeg;base64,bbb',
			})
		);
		expect(html).toContain('data-layout="message"');
		expect(html).toContain('<audio');
		expect(html).toContain('MP3');
	});
});
