import { describe, expect, it } from 'vitest';
import { exportBundleToMarkdown, htmlToPlainText, sanitizeRichHtml } from '../index';

describe('rich-text sanitizer & Markdown export', () => {
  it('strips scripts, iframes, event handlers, and unsafe URLs while preserving formatting', () => {
    const dirty =
      '<h2 onclick="alert(1)">Sermon</h2><script>alert("xss")</script>' +
      '<p>Read <strong>John 3:16</strong> and <a href="javascript:alert(1)">bad</a> ' +
      'or <a href="/bible/WEB/JHN.3.16">good</a> or <a href="//evil.test">proto</a>.</p>' +
      '<img src=x onerror=alert(1)>';
    const clean = sanitizeRichHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('//evil.test');
    expect(clean).toContain('<h2>Sermon</h2>');
    expect(clean).toContain('<strong>John 3:16</strong>');
    expect(clean).toContain('<a href="/bible/WEB/JHN.3.16">good</a>');
    expect(htmlToPlainText(clean)).toContain('Sermon');
  });

  it('exports personal notes, highlights, and bookmarks cleanly to Markdown', () => {
    const md = exportBundleToMarkdown({
      exported_at: '2026-12-30T12:00:00Z',
      notes: [
        { title: 'Grace', template: 'prayer', prayer_status: 'answered', content_text: 'Thank you Lord.', updated_at: '2026-12-30' },
        { title: 'Secret', template: 'free', is_encrypted: true, content_text: 'SUPER_SECRET_ENC_BLOB_123', updated_at: '2026-12-30' },
      ],
      bible_highlights: [{ osis_range: 'JHN.3.16', translation_code: 'WEB', color: 'yellow' }],
      bible_bookmarks: [{ osis_id: 'PSA.23.1', translation_code: 'KJV', label: 'Psalms 23:1' }],
    });
    expect(md).toContain('### Grace (prayer)');
    expect(md).toContain('Thank you Lord.');
    expect(md).toContain('End-to-End Encrypted Entry');
    expect(md).not.toContain('SUPER_SECRET_ENC_BLOB_123');
    expect(md).toContain('JHN.3.16');
    expect(md).toContain('Psalms 23:1');
  });
});
