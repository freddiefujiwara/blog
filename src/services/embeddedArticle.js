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
