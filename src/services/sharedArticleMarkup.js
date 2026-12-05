import { renderMarkdown } from './markdown';

const TAGS = new Set('A P H1 H2 H3 H4 H5 H6 BR HR DIV SPAN STRONG B EM I DEL S BLOCKQUOTE PRE CODE UL OL LI TABLE THEAD TBODY TR TH TD IMG'.split(' '));
const DROP = new Set('IFRAME OBJECT EMBED SCRIPT STYLE LINK META SVG MATH TEMPLATE'.split(' '));
const ANCHOR = /^(?:h-|item-)[a-f0-9]+(?:-\d+)?$/;
const IMAGE_MIME = /^image\/(png|jpeg|gif|webp)$/;
const BASE64 = /^[a-zA-Z0-9+/]+={0,2}$/;

// The input fragment is inert. Rebuild it using only the elements and
// attributes needed for an article. Nothing here loads a third-party URL.
export const sharedArticleMarkup = (markdown, images) => {
  const input = document.createElement('template');
  input.innerHTML = renderMarkdown(markdown, 'ja');
  const result = document.createElement('template');
  const walk = (node, dest) => {
    if (node.nodeType === 3) { dest.append(node.textContent); return; }
    if (node.nodeType !== 1 || DROP.has(node.tagName) || node.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
    const tag = node.tagName;
    let target = dest;
    if (TAGS.has(tag)) {
      if (tag === 'IMG') {
        const match = /^https:\/\/article-share\.invalid\/image\/(\d+)$/.exec(node.getAttribute('src') || '');
        const image = match && images[Number(match[1])];
        if (!image || !IMAGE_MIME.test(image.type) || !BASE64.test(image.data)) return;
        const out = document.createElement('img');
        out.src = `data:${image.type};base64,${image.data}`;
        out.alt = node.getAttribute('alt') || '';
        dest.append(out);
        return;
      }
      const href = node.getAttribute('href') || '';
      if (tag !== 'A' || ANCHOR.test(href.slice(1)) && href.startsWith('#')) {
        target = document.createElement(tag);
        if (tag === 'A') target.setAttribute('href', href);
        const id = node.id;
        if (ANCHOR.test(id)) target.id = id;
        if (tag === 'DIV' && node.className === 'table-wrap') target.className = 'table-wrap';
        dest.append(target);
      }
    }
    node.childNodes.forEach((child) => walk(child, target));
  };
  input.content.childNodes.forEach((node) => walk(node, result.content));
  return result.innerHTML;
};
