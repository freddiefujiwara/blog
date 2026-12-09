// Article body embedded in the per-article shell at build time
// (see scripts/generate-article-shells.mjs). Rendering it needs
// no API round trip; useBlog revalidates in the background.
export const readEmbeddedArticle = (id, lang) => {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('embedded-article');
  if (!el) return null;
  try {
    const data = JSON.parse(el.textContent);
    if (!data || data.id !== id || data.lang !== lang) return null;
    if (typeof data.title !== 'string' || typeof data.markdown !== 'string') return null;
    return { id: data.id, title: data.title, markdown: data.markdown, tags: data.tags };
  } catch {
    return null;
  }
};

// Same embedded body, fetched from another article's shell.
// Navigation and prefetch use this instead of the GAS API, so
// paging through articles stays same-origin. Null when the
// shell has no embedded body (huge article, staging, brand-new
// article) — the caller falls back to the API.
export const fetchEmbeddedArticle = async (id, lang) => {
  try {
    const prefix = lang === 'en' || lang === 'zh' ? `${lang}/` : '';
    const response = await fetch(`${import.meta.env.BASE_URL}${prefix}${id}`);
    if (!response.ok) return null;
    const html = await response.text();
    const match = html.match(/id="embedded-article">([^<]*)</);
    if (!match) return null;
    const data = JSON.parse(match[1]);
    if (!data || data.id !== id || data.lang !== lang) return null;
    if (typeof data.title !== 'string' || typeof data.markdown !== 'string') return null;
    return { id: data.id, title: data.title, markdown: data.markdown, tags: data.tags };
  } catch {
    return null;
  }
};
