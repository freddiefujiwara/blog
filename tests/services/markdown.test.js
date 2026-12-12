import { describe, expect, it } from 'vitest';
import { expandAnchorMarkers, extractTocFromHtml, hashHeadingText, hashItemText, localizeBlogHref, opensInNewTab, renderMarkdown, splitHtmlAtTocMarkers, wrapTables } from '../../src/services/markdown';

describe('hashHeadingText', () => {
  it('returns a short ASCII id', () => {
    expect(hashHeadingText('障害1：テスト、です')).toMatch(/^h-[0-9a-f]{8}$/);
  });

  it('is deterministic and text-sensitive', () => {
    expect(hashHeadingText('見出しA')).toBe(hashHeadingText('見出しA'));
    expect(hashHeadingText('見出しA')).not.toBe(hashHeadingText('見出しB'));
  });
});

describe('renderMarkdown', () => {
  it('gives a heading the hashed id of its text', () => {
    const text = '障害1：テスト、です';
    const html = renderMarkdown(`## ${text}`);
    expect(html).toContain(`<h2 id="${hashHeadingText(text)}">${text}</h2>`);
  });

  it('makes duplicate heading ids unique with a numeric suffix', () => {
    const base = hashHeadingText('見出し');
    const html = renderMarkdown('## 見出し\n\n## 見出し\n\n## 見出し');
    expect(html).toContain(`<h2 id="${base}">見出し</h2>`);
    expect(html).toContain(`<h2 id="${base}-2">見出し</h2>`);
    expect(html).toContain(`<h2 id="${base}-3">見出し</h2>`);
  });

  it('derives the id from the plain text of a heading with inline markup', () => {
    const html = renderMarkdown('## **太字**の見出し');
    expect(html).toContain(`id="${hashHeadingText('太字の見出し')}"`);
    expect(html).toContain('<strong>太字</strong>');
  });

  it('leaves non-heading content as before', () => {
    const html = renderMarkdown('ただの本文です');
    expect(html).toContain('<p>ただの本文です</p>');
  });
});

describe('renderMarkdown tildes', () => {
  it('does not strike text wrapped in a single pair of tildes', () => {
    // Translations render the Japanese wave dash (～…～) as ~...~;
    // the wrapped phrase must stay plain text, not a deletion.
    const html = renderMarkdown('Japanese Language Class ~Would you like to become a volunteer?~');
    expect(html).not.toContain('<del>');
    expect(html).toContain('~Would you like to become a volunteer?~');
  });

  it('does not strike text between two range tildes on one line', () => {
    const html = renderMarkdown('9:00~12:00 と 13:00~17:00');
    expect(html).not.toContain('<del>');
    expect(html).toContain('9:00~12:00');
    expect(html).toContain('13:00~17:00');
  });

  it('still strikes text wrapped in double tildes', () => {
    const html = renderMarkdown('~~取り消し~~');
    expect(html).toContain('<del>取り消し</del>');
  });

  it('leaves tildes inside code spans and link destinations untouched', () => {
    const html = renderMarkdown('`~a~` と [x](https://example.com/~user)');
    expect(html).toContain('<code>~a~</code>');
    expect(html).toContain('href="https://example.com/~user"');
  });
});

describe('renderMarkdown anchor markers', () => {
  it('anchors the title above an [[アンカーリンク]] marker and replaces the marker with a share icon row', () => {
    const html = renderMarkdown('![イラスト](https://example.com/a.jpg)\n\n**沖縄に長期滞在したい**\n\n目標：50歳台\n\n[[アンカーリンク]]\n\nメモです。');
    const id = hashItemText('沖縄に長期滞在したい');
    expect(html).toContain(`<p id="${id}"><strong>沖縄に長期滞在したい</strong></p>`);
    const row = '<p class="item-share" role="group" aria-label="この項目へのリンク">';
    expect(html).toContain(row);
    expect(html.indexOf('<p>目標：50歳台</p>')).toBeLessThan(html.indexOf(row));
    expect(html.indexOf(row)).toBeLessThan(html.indexOf('<p>メモです。</p>'));
    expect(html).not.toContain('アンカーリンク');
    // Icon-only row: X, Facebook, Threads, copy — no text labels,
    // no LINE, and without an article id the destination is the
    // bare fragment, exactly where the old text link pointed.
    expect(html.match(/class="item-share-btn"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Xで共有"');
    expect(html).toContain('aria-label="Facebookで共有"');
    expect(html).toContain('aria-label="Threadsで共有"');
    expect(html).not.toContain('LINE');
    expect(html).toContain(`data-copy-url="#${id}"`);
    expect(html).toContain(encodeURIComponent(`#${id}`));
  });

  it('keeps the item title when its description starts with a hashtag', () => {
    const title = '1. トイレットペーパー ダブル';
    const md = '**' + title + '**\n\n#川口製品\n説明文です。\n\n[[アンカーリンク]]';
    const html = renderMarkdown(md);
    const id = hashItemText(title);
    expect(html).toContain('<p id="' + id + '"><strong>' + title + '</strong></p>');
    expect(html).toContain('<p class="item-share" role="group" aria-label="この項目へのリンク">');
    expect(html).toContain('data-copy-url="#' + id + '"');
    expect(html).toContain('#川口製品');
  });

  it('keeps the item title when its description starts with a hashtag', () => {
    const title = '1. トイレットペーパー ダブル';
    const md = '**' + title + '**\n\n#川口製品\n説明文です。\n\n[[アンカーリンク]]';
    const html = renderMarkdown(md);
    const id = hashItemText(title);
    expect(html).toContain('<p id="' + id + '"><strong>' + title + '</strong></p>');
    expect(html).toContain('<p class="item-link"><a href="#' + id + '">この項目へのリンク</a></p>');
    expect(html).toContain('#川口製品');
  });

  it('accepts the full-width marker variant', () => {
    const html = renderMarkdown('**タイトル**\n\n［［アンカーリンク］］');
    expect(html).toContain(`<p id="${hashItemText('タイトル')}">`);
    expect(html).toContain('class="item-share"');
  });

  it('adds no anchor when the article has no marker, even for image + bold items', () => {
    const html = renderMarkdown('![イラスト](https://example.com/a.jpg)\n\n**タイトル**\n\n目標：50歳台');
    expect(html).not.toContain('id="item-');
    expect(html).not.toContain('item-share');
    expect(html).toContain('<p><strong>タイトル</strong></p>');
  });

  it('drops a marker with no bold title above it', () => {
    const html = renderMarkdown('導入文です。\n\n[[アンカーリンク]]\n\n本文です。');
    expect(html).not.toContain('item-share');
    expect(html).not.toContain('アンカーリンク');
    expect(html).toContain('<p>本文です。</p>');
  });

  it('does not bind a marker across a heading', () => {
    const html = renderMarkdown('**タイトル**\n\n## 見出し\n\n[[アンカーリンク]]');
    expect(html).not.toContain('id="item-');
    expect(html).not.toContain('item-share');
  });

  it('binds the marker to the most recent title only', () => {
    const html = renderMarkdown('**一つ目**\n\n**二つ目**\n\n[[アンカーリンク]]');
    expect(html).toContain('<p><strong>一つ目</strong></p>');
    expect(html).toContain(`<p id="${hashItemText('二つ目')}">`);
  });

  it('suffixes repeated anchored titles like repeated headings', () => {
    const md = '**同じ題**\n\n[[アンカーリンク]]\n\n**同じ題**\n\n[[アンカーリンク]]';
    const html = renderMarkdown(md);
    expect(html).toContain(`<p id="${hashItemText('同じ題')}">`);
    expect(html).toContain(`<p id="${hashItemText('同じ題')}-2">`);
    expect(html).toContain(`data-copy-url="#${hashItemText('同じ題')}-2"`);
  });
  it('shares the canonical fragment URL when the article id is known', () => {
    const html = renderMarkdown('**沖縄に長期滞在したい**\n\n[[アンカーリンク]]', 'ja', { articleId: 'abc123' });
    const id = hashItemText('沖縄に長期滞在したい');
    const itemUrl = `https://freddiefujiwara.com/blog/abc123#${id}`;
    expect(html).toContain(`data-copy-url="${itemUrl}"`);
    // X intent: item title as text, encoded fragment URL as url.
    expect(html).toContain(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent('沖縄に長期滞在したい')}&amp;url=${encodeURIComponent(itemUrl)}`
    );
    expect(html).toContain(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(itemUrl)}`
    );
    expect(html).toContain(
      `https://www.threads.net/intent/post?text=${encodeURIComponent(`沖縄に長期滞在したい\n${itemUrl}`)}`
    );
  });

  it('uses the language-prefixed canonical URL on translated pages', () => {
    const html = renderMarkdown('**Item**\n\n[[アンカーリンク]]', 'en', { articleId: 'abc123' });
    expect(html).toContain(`data-copy-url="https://freddiefujiwara.com/blog/en/abc123#${hashItemText('Item')}"`);
  });
});

describe('expandAnchorMarkers', () => {
  it('leaves markdown without markers untouched', () => {
    const md = '## 見出し\n\n**太字**\n\n本文です。';
    expect(expandAnchorMarkers(md)).toBe(md);
    expect(expandAnchorMarkers('')).toBe('');
    expect(expandAnchorMarkers(null)).toBe('');
  });
});

describe('renderMarkdown tables', () => {
  it('wraps a table in a horizontally scrollable box', () => {
    const html = renderMarkdown('| 名前 | 値 |\n| --- | --- |\n| freddiefujiwara.github.io | 8.8 MB |');
    expect(html).toContain('<div class="table-wrap"><table>');
    expect(html).toContain('</table></div>');
  });

  it('wraps every table when an article has several', () => {
    const md = '| A |\n| --- |\n| 1 |\n\n| B |\n| --- |\n| 2 |';
    const html = renderMarkdown(md);
    expect(html.split('<div class="table-wrap">')).toHaveLength(3);
  });

  it('does not wrap an escaped table inside a code block', () => {
    const html = renderMarkdown('```\n<table>\n```');
    expect(html).not.toContain('table-wrap');
  });
});

describe('wrapTables', () => {
  it('leaves table-less HTML unchanged', () => {
    expect(wrapTables('<p>本文です</p>')).toBe('<p>本文です</p>');
  });

  it('keeps attributes on the table tag', () => {
    expect(wrapTables('<table class="x"><tr><td>1</td></tr></table>'))
      .toBe('<div class="table-wrap"><table class="x"><tr><td>1</td></tr></table></div>');
  });
});

describe('renderMarkdown link targets', () => {
  it('opens external links in a new tab', () => {
    const html = renderMarkdown('[例](https://example.com/page)');
    expect(html).toContain('<a href="https://example.com/page" target="_blank" rel="noopener noreferrer">例</a>');
  });

  it('opens other apps on the same site in a new tab', () => {
    const html = renderMarkdown('[健康](https://freddiefujiwara.com/health/)');
    expect(html).toContain('target="_blank"');
    const pathHtml = renderMarkdown('[健康](/health/)');
    expect(pathHtml).toContain('target="_blank"');
  });

  it('keeps the site short URLs with internal destinations in the same tab', () => {
    const html = renderMarkdown('[持ち物](https://freddiefujiwara.com/everything-i-own/)');
    expect(html).toContain('<a href="https://freddiefujiwara.com/everything-i-own/">持ち物</a>');
    expect(html).not.toContain('target=');
    const pathHtml = renderMarkdown('[川口の歌](/music)');
    expect(pathHtml).toContain('<a href="/music">川口の歌</a>');
    expect(pathHtml).not.toContain('target=');
  });

  it('keeps links under /blog in the same tab', () => {
    const urlHtml = renderMarkdown('[前回](https://freddiefujiwara.com/blog/abc)');
    expect(urlHtml).toContain('<a href="https://freddiefujiwara.com/blog/abc">前回</a>');
    const pathHtml = renderMarkdown('[前回](/blog/abc)');
    expect(pathHtml).toContain('<a href="/blog/abc">前回</a>');
    expect(pathHtml).not.toContain('target=');
  });

  it('keeps fragment links in the same tab', () => {
    const html = renderMarkdown('[障害1](#h-12345678)');
    expect(html).toContain('<a href="#h-12345678">障害1</a>');
    expect(html).not.toContain('target=');
  });

  it('leaves non-web links untouched', () => {
    const html = renderMarkdown('[メール](mailto:a@example.com)');
    expect(html).not.toContain('target=');
  });
});

describe('localizeBlogHref', () => {
  it('prefixes relative and absolute blog URLs with the language', () => {
    expect(localizeBlogHref('/blog/abc', 'en')).toBe('/blog/en/abc');
    expect(localizeBlogHref('/blog/tag/技術', 'zh')).toBe('/blog/zh/tag/技術');
    expect(localizeBlogHref('/blog/', 'en')).toBe('/blog/en/');
    expect(localizeBlogHref('/blog', 'en')).toBe('/blog/en');
    expect(localizeBlogHref('https://freddiefujiwara.com/blog/abc', 'en'))
      .toBe('https://freddiefujiwara.com/blog/en/abc');
  });

  it('keeps query strings and fragments after the prefixed path', () => {
    expect(localizeBlogHref('/blog/abc#item-12345678', 'en')).toBe('/blog/en/abc#item-12345678');
    expect(localizeBlogHref('https://freddiefujiwara.com/blog/abc?x=1', 'zh'))
      .toBe('https://freddiefujiwara.com/blog/zh/abc?x=1');
  });

  it('leaves already-prefixed, Japanese and non-blog hrefs untouched', () => {
    expect(localizeBlogHref('/blog/en/abc', 'zh')).toBe('/blog/en/abc');
    expect(localizeBlogHref('https://freddiefujiwara.com/blog/zh/abc', 'en'))
      .toBe('https://freddiefujiwara.com/blog/zh/abc');
    expect(localizeBlogHref('/blog/abc', 'ja')).toBe('/blog/abc');
    expect(localizeBlogHref('/blog/abc', 'fr')).toBe('/blog/abc');
    expect(localizeBlogHref('https://example.com/blog/abc', 'en')).toBe('https://example.com/blog/abc');
    expect(localizeBlogHref('https://freddiefujiwara.com/music', 'en'))
      .toBe('https://freddiefujiwara.com/music');
    expect(localizeBlogHref('#h-12345678', 'en')).toBe('#h-12345678');
    expect(localizeBlogHref('', 'en')).toBe('');
  });
});

describe('renderMarkdown in a translated language', () => {
  it('prefixes blog links in the body with the reading language', () => {
    const html = renderMarkdown('[前回](https://freddiefujiwara.com/blog/abc)', 'en');
    expect(html).toContain('<a href="https://freddiefujiwara.com/blog/en/abc">前回</a>');
    expect(html).not.toContain('target=');
    const pathHtml = renderMarkdown('[前回](/blog/abc)', 'zh');
    expect(pathHtml).toContain('<a href="/blog/zh/abc">前回</a>');
  });

  it('prefixes blog link cards with the reading language', () => {
    const card = '<a class="link-card" href="https://freddiefujiwara.com/blog/abc" target="_blank" rel="noopener noreferrer"><span class="link-card-body">x</span></a>';
    const html = renderMarkdown(card, 'en');
    expect(html).toContain('<a class="link-card" href="https://freddiefujiwara.com/blog/en/abc"');
  });

  it('leaves external links and Japanese rendering unchanged', () => {
    const html = renderMarkdown('[例](https://example.com/page)', 'en');
    expect(html).toContain('<a href="https://example.com/page" target="_blank" rel="noopener noreferrer">例</a>');
    const jaHtml = renderMarkdown('[前回](/blog/abc)');
    expect(jaHtml).toContain('<a href="/blog/abc">前回</a>');
  });
});

describe('renderMarkdown bare URLs in Japanese text', () => {
  it('stops a bare URL at Japanese text that follows without a space', () => {
    const html = renderMarkdown('ステージング（https://freddiefujiwara.com/staging/）で新セクションの表示を確認済み。本人のマージ待ち。');
    expect(html).toContain('>https://freddiefujiwara.com/staging/</a>）で新セクションの表示を確認済み。本人のマージ待ち。');
    expect(html).not.toContain('マージ待ち。</a>');
  });

  it('links only the URL when a space follows it', () => {
    const html = renderMarkdown('URLは https://freddiefujiwara.com のまま。');
    expect(html).toContain('>https://freddiefujiwara.com</a> のまま。');
  });

  it('keeps a bare /blog URL in the same tab', () => {
    const html = renderMarkdown('前回（https://freddiefujiwara.com/blog/abc）を見てください');
    expect(html).toContain('<a href="https://freddiefujiwara.com/blog/abc">https://freddiefujiwara.com/blog/abc</a>）を見てください');
    expect(html).not.toContain('target=');
  });

  it('leaves Markdown link destinations untouched', () => {
    const html = renderMarkdown('[例](https://example.com/page)');
    expect(html).toContain('<a href="https://example.com/page" target="_blank" rel="noopener noreferrer">例</a>');
  });

  it('leaves URLs inside code spans untouched', () => {
    const html = renderMarkdown('`https://example.com` を参照');
    expect(html).toContain('<code>https://example.com</code>');
    expect(html).not.toContain('&lt;https');
  });

  it('leaves URLs inside a link card description untouched', () => {
    const card = '<a class="link-card" href="https://example.com/archives/146730" target="_blank" rel="noopener noreferrer">'
      + '<span class="link-card-body"><span class="link-card-title">お店の記事</span>'
      + '<span class="link-card-description">紹介文です(^O^) https://example.com/arc</span>'
      + '<span class="link-card-domain">example.com</span></span></a>';
    const html = renderMarkdown(card);
    // The card stays one anchor: no nested link splits it apart.
    expect((html.match(/<a /g) || [])).toHaveLength(1);
    expect(html).toContain('紹介文です(^O^) https://example.com/arc');
    expect(html).not.toContain('&lt;https://example.com/arc&gt;');
  });

  it('leaves URLs inside HTML attributes untouched', () => {
    const html = renderMarkdown('<a href="https://example.com/x">タイトル</a>');
    expect(html).toContain('<a href="https://example.com/x">タイトル</a>');
    expect(html).not.toContain('&lt;https');
  });
});

describe('extractTocFromHtml', () => {
  it('lists ## and ### headings with the ids renderMarkdown assigned', () => {
    const html = renderMarkdown('# タイトル\n\n## 見出しA\n\n本文\n\n### 小見出し\n\n#### 深すぎる見出し\n\n## 見出しB');
    const toc = extractTocFromHtml(html);
    expect(toc.map((e) => e.level)).toEqual([2, 3, 2]);
    expect(toc.map((e) => e.text)).toEqual(['見出しA', '小見出し', '見出しB']);
    expect(toc[0].id).toBe(hashHeadingText('見出しA'));
    expect(toc[1].id).toBe(hashHeadingText('小見出し'));
    for (const entry of toc) {
      expect(html).toContain(`id="${entry.id}"`);
    }
  });

  it('keeps the duplicate suffix so repeated headings stay distinct', () => {
    const html = renderMarkdown('## 同じ見出し\n\n## 同じ見出し');
    const toc = extractTocFromHtml(html);
    expect(toc).toHaveLength(2);
    expect(toc[0].id).toBe(hashHeadingText('同じ見出し'));
    expect(toc[1].id).toBe(`${hashHeadingText('同じ見出し')}-2`);
  });

  it('strips inline markup from heading text', () => {
    const html = renderMarkdown('## **太字**と`コード`の見出し');
    const toc = extractTocFromHtml(html);
    expect(toc).toHaveLength(1);
    expect(toc[0].text).toBe('太字とコードの見出し');
  });

  it('returns an empty list when there are no matching headings', () => {
    expect(extractTocFromHtml('<p>本文だけ</p>')).toEqual([]);
    expect(extractTocFromHtml('')).toEqual([]);
    expect(extractTocFromHtml(null)).toEqual([]);
  });
});

describe('splitHtmlAtTocMarkers', () => {
  it('splits at a paragraph containing only the marker', () => {
    expect(splitHtmlAtTocMarkers('<p>Intro</p><p>[[目次]]</p><p>Body</p>')).toEqual([
      '<p>Intro</p>',
      '<p>Body</p>'
    ]);
  });

  it('accepts the full-width bracket variant', () => {
    expect(splitHtmlAtTocMarkers('<p>Intro</p><p>［［目次］］</p><p>Body</p>')).toEqual([
      '<p>Intro</p>',
      '<p>Body</p>'
    ]);
  });

  it('splits at every marker when several are present', () => {
    const html = '<p>A</p><p>[[目次]]</p><p>B</p><p>[[目次]]</p><p>C</p>';
    expect(splitHtmlAtTocMarkers(html)).toEqual(['<p>A</p>', '<p>B</p>', '<p>C</p>']);
  });

  it('returns null when the marker is not alone in its paragraph', () => {
    expect(splitHtmlAtTocMarkers('<p>前 [[目次]] 後</p>')).toBeNull();
  });

  it('returns null when there is no marker', () => {
    expect(splitHtmlAtTocMarkers('<p>Intro</p>')).toBeNull();
    expect(splitHtmlAtTocMarkers('')).toBeNull();
    expect(splitHtmlAtTocMarkers(null)).toBeNull();
  });
});

describe('opensInNewTab', () => {
  it('keeps /blog links in the same tab', () => {
    expect(opensInNewTab('/blog/some-id')).toBe(false);
    expect(opensInNewTab('https://freddiefujiwara.com/blog/some-id')).toBe(false);
  });

  it('keeps the site short URLs with internal destinations in the same tab', () => {
    expect(opensInNewTab('https://freddiefujiwara.com/music')).toBe(false);
    expect(opensInNewTab('/music')).toBe(false);
    expect(opensInNewTab('/map/')).toBe(false);
    expect(opensInNewTab('https://freddiefujiwara.com/chinese')).toBe(false);
  });

  it('opens short URLs that leave the site in a new tab', () => {
    expect(opensInNewTab('https://freddiefujiwara.com/instagram')).toBe(true);
    expect(opensInNewTab('/room')).toBe(true);
  });

  it('opens external links in a new tab and anchors in the same tab', () => {
    expect(opensInNewTab('https://example.com/')).toBe(true);
    expect(opensInNewTab('#toc')).toBe(false);
  });
});
