import { afterEach, describe, expect, it } from 'vitest';
import { readEmbeddedArticle } from '../../src/services/embeddedArticle';

const embed = (data) => {
  const el = document.createElement('script');
  el.type = 'application/json';
  el.id = 'embedded-article';
  el.textContent = JSON.stringify(data);
  document.head.appendChild(el);
};

afterEach(() => {
  document.getElementById('embedded-article')?.remove();
});

describe('readEmbeddedArticle', () => {
  it('idと言語が合えば記事を返す', () => {
    embed({ id: 'A', lang: 'ja', title: '題', markdown: '本文', tags: ['技術'] });
    expect(readEmbeddedArticle('A', 'ja')).toEqual({ id: 'A', title: '題', markdown: '本文', tags: ['技術'] });
  });
  it('idや言語が違えば null', () => {
    embed({ id: 'A', lang: 'ja', title: '題', markdown: '本文', tags: [] });
    expect(readEmbeddedArticle('B', 'ja')).toBeNull();
    expect(readEmbeddedArticle('A', 'en')).toBeNull();
  });
  it('無ければ null', () => {
    expect(readEmbeddedArticle('A', 'ja')).toBeNull();
  });
});
