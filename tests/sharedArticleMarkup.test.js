import { describe, expect, it } from 'vitest';
import { sharedArticleMarkup } from '../src/services/sharedArticleMarkup';
import { extractTocFromHtml } from '../src/services/markdown';

describe('isolated article preview', () => {
  it('retains text, headings, table layout, and only authorized images', () => {
    const html = sharedArticleMarkup(
      '## Section\n\n![Diagram](https://article-share.invalid/image/0)\n\n' +
      '![Other](https://article-share.invalid/image/9)\n\n![External](https://example.test/private.png)\n\n' +
      '| one | two |\n| --- | --- |\n| a | b |',
      [{ type: 'image/png', data: 'AQID' }]);
    expect(html).toContain('src="data:image/png;base64,AQID"');
    expect(html).not.toMatch(/article-share\.invalid|example\.test/);
    expect(html).toContain('class="table-wrap"');
    expect(extractTocFromHtml(html)[0].text).toBe('Section');
  });

  it('removes navigation, external media, and unapproved attributes from all markup', () => {
    const html = sharedArticleMarkup(
      '[Another draft](/blog/staging/other)\n\n' +
      '<a href="#h-f1a2">本文の見出し</a>\n\n' +
      '<img src="https://article-share.invalid/image/0" srcset="/draft" onerror="window.x=1">' +
      '<iframe src="/blog/staging/other"></iframe><script>window.x=2</script><div id="unexpected">text</div>',
      [{ type: 'image/png', data: 'AQID' }]);
    expect(html).toContain('Another draft');
    expect(html).toContain('href="#h-f1a2"');
    expect(html).not.toMatch(/blog\/staging|srcset|onerror|window\.x|unexpected/);
  });
});
