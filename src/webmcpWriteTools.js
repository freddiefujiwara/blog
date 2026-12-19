// WebMCP tools that act as the signed-in owner (staging only).
//
// The only owner write on the blog's screen that gives nothing secret
// back is "共有を停止" in the per-article share dialog
// (ArticleShareButton.vue), so that is the one write tool here, next to
// the status read the dialog makes when it opens. Both use the same
// blog-gas actions as the dialog (article_share_status /
// revoke_article_share) through articleShareRequest.
//
// They work only while this browser is signed in as the owner (the
// session token from the Google sign-in, the one canIssueShareLink()
// checks). A visitor's magic link (#share=) is read-only and never
// counts. Right before every request, and again after it answers, each
// call checks that the session is still the one saved on this device;
// after a sign-out or a new sign-in the call returns an error and the
// screen is left alone. Tokens and share links are never returned.
import { articleShareRequest } from './services/articleShare';
import { canIssueShareLink, getSessionToken } from './services/auth';

// Article ids are Google Doc ids (the same pattern as webmcpTools.js).
const ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

// The share dialog listens for this so an open dialog stops showing a
// link that no longer works.
export const ARTICLE_SHARE_CHANGED_EVENT = 'blog:article-share-changed';

const NOT_SIGNED_IN = { error: 'Not signed in as the blog owner. Sign in on the staging blog with Google first.' };
const SESSION_ENDED = { error: 'The session changed or ended. Sign in on the page again.' };

class SessionChangedError extends Error {
  constructor() {
    super('session changed');
    this.sessionChanged = true;
  }
}

// request(action, fields) -> backend answer (throws on error)
// getSession() -> the owner session saved on this device, or ''
// notify(id, detail) -> tells the screen the share state changed
export function buildBlogWriteTools({
  request = articleShareRequest,
  getSession = () => (canIssueShareLink() ? getSessionToken() : ''),
  getCurrentPostId = () => '',
  notify = (id, detail) => {
    window.dispatchEvent(new CustomEvent(ARTICLE_SHARE_CHANGED_EVENT, { detail: { id, ...detail } }));
  },
} = {}) {
  const current = () => {
    try {
      return getSession() || '';
    } catch {
      return '';
    }
  };
  // The token is read from storage in the same tick as the request, so
  // the request always goes out with `session`.
  const send = async (session, action, id) => {
    if (!session || current() !== session) throw new SessionChangedError();
    const result = await request(action, { id, session_token: session });
    if (current() !== session) throw new SessionChangedError();
    return result;
  };
  const failure = (error, what) => {
    if (error && error.sessionChanged) return SESSION_ENDED;
    if (error && error.message === 'unauthorized') {
      return { error: 'The owner session has expired. Sign in on the page again.' };
    }
    return { error: `Could not ${what}. Check the sign-in and the staging share settings.` };
  };
  const idOf = (input) => {
    if (input && input.id !== undefined) {
      const id = typeof input.id === 'string' ? input.id.trim() : '';
      return ID_PATTERN.test(id) ? id : null;
    }
    const open = getCurrentPostId();
    return typeof open === 'string' && ID_PATTERN.test(open) ? open : null;
  };
  const badId = { error: 'id must be a post id from search_posts (or open the post first).' };
  const idSchema = {
    type: 'string',
    description: 'Post id from search_posts. Defaults to the post that is open now.',
  };

  return [
    {
      name: 'get_article_share_status',
      description:
        'Tell whether one post currently has a one-article share link ("この記事だけ共有"), and until when. Owner only, staging only. The link itself is never returned.',
      inputSchema: { type: 'object', properties: { id: idSchema } },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        const session = current();
        if (!session) return NOT_SIGNED_IN;
        const id = idOf(input);
        if (!id) return badId;
        let result;
        try {
          result = await send(session, 'article_share_status', id);
        } catch (error) {
          return failure(error, 'read the share status');
        }
        const expiresAt = result && typeof result.expires_at === 'string' ? result.expires_at : null;
        return { id, shared: Boolean(expiresAt), expires_at: expiresAt };
      },
    },
    {
      name: 'stop_article_share',
      description:
        'Stop sharing one post: the one-article share link ("この記事だけ共有") stops working for everyone who has it, the same as "共有を停止" on the page. Owner only, staging only. This cannot be undone; a new link would be a different link.',
      inputSchema: { type: 'object', properties: { id: idSchema } },
      annotations: { readOnlyHint: false, destructiveHint: true },
      async execute(input = {}) {
        const session = current();
        if (!session) return NOT_SIGNED_IN;
        const id = idOf(input);
        if (!id) return badId;
        try {
          await send(session, 'revoke_article_share', id);
        } catch (error) {
          return failure(error, 'stop sharing the post');
        }
        try {
          notify(id, { expires_at: null });
        } catch {
          // The dialog re-reads the status when it opens again.
        }
        return { ok: true, id, shared: false };
      },
    },
  ];
}
