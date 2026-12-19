<template>
  <span class="article-share-button">
    <button type="button" @click="open">この記事だけ共有</button>
    <dialog ref="dialog" aria-labelledby="article-share-title" @close="closed">
      <h2 id="article-share-title">この記事だけ共有</h2>
      <p>{{ articleTitle }}</p>
      <p>発行時点の版を7日間共有します。リンクを知っている人はログインせずに読めます。</p>
      <p v-if="expiresAt" role="status">有効期限：{{ new Date(expiresAt).toLocaleString('ja-JP') }}</p>
      <div v-if="url">
        <label>共有リンク <input type="url" readonly :value="url" @focus="$event.target.select()"></label>
        <button type="button" @click="copy">{{ copied ? 'コピーしました' : 'リンクをコピー' }}</button>
      </div>
      <p v-if="error" role="status">{{ error }}</p>
      <div class="article-share-actions">
        <button type="button" :disabled="busy || !available" @click="issue">
          {{ expiresAt ? 'リンクを作り直す（前のリンクは無効）' : 'リンクを作成' }}
        </button>
        <button v-if="expiresAt" type="button" :disabled="busy" @click="revoke">共有を停止</button>
        <form method="dialog"><button type="submit" :disabled="busy">閉じる</button></form>
      </div>
    </dialog>
  </span>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { getSessionToken } from '../services/auth';
import { articleShareRequest, articleShareUrl, newArticleShareToken } from '../services/articleShare';
import { ARTICLE_SHARE_CHANGED_EVENT } from '../webmcpWriteTools';

const props = defineProps({ articleId: { type: String, required: true }, articleTitle: { type: String, required: true } });
const dialog = ref(null);
const expiresAt = ref(null);
const url = ref('');
const copied = ref(false);
const error = ref('');
const busy = ref(false);
const available = ref(false);
const request = async (action, fields = {}) => {
  busy.value = true;
  error.value = '';
  try {
    return await articleShareRequest(action, { id: props.articleId, session_token: getSessionToken(), ...fields });
  } catch (e) {
    error.value = ({
      snapshot_image: 'この記事の画像を含む共有版を作れませんでした。画像形式やサイズをご確認ください。',
      share_limit: '有効な共有リンクが上限に達しました。別の記事の共有を停止してください。',
    })[e.message] || '操作できませんでした。ログインとステージングの共有設定をご確認ください。';
    return null;
  } finally {
    busy.value = false;
  }
};
const open = async () => {
  dialog.value.showModal();
  const result = await request('article_share_status');
  available.value = !!result;
  if (result) expiresAt.value = result.expires_at;
};
const issue = async () => {
  const token = newArticleShareToken();
  const result = await request('issue_article_share', { token });
  if (!result?.expires_at) return;
  expiresAt.value = result.expires_at;
  url.value = articleShareUrl(token);
  copied.value = false;
};
const revoke = async () => {
  const result = await request('revoke_article_share');
  if (!result) return;
  expiresAt.value = null;
  url.value = '';
};
const copy = async () => {
  try { await navigator.clipboard.writeText(url.value); copied.value = true; }
  catch { error.value = '自動コピーできませんでした。表示されたURLを選択してコピーしてください。'; }
};
const closed = () => { url.value = ''; copied.value = false; available.value = false; };
// A WebMCP tool stopped this post's share: an open dialog must not keep
// offering a link that no longer works.
const onShareChanged = (event) => {
  if (event.detail?.id !== props.articleId) return;
  expiresAt.value = event.detail.expires_at || null;
  url.value = '';
  copied.value = false;
};
onMounted(() => window.addEventListener(ARTICLE_SHARE_CHANGED_EVENT, onShareChanged));
onBeforeUnmount(() => window.removeEventListener(ARTICLE_SHARE_CHANGED_EVENT, onShareChanged));
</script>

<style scoped>
.article-share-button { margin-inline: .55rem; }
button { font: inherit; cursor: pointer; }
dialog { color: var(--text, #241f1b); background: var(--surface, #fff); border: 1px solid var(--border, #c4b8ad); border-radius: .65rem; text-align: left; line-height: 1.5; padding: 1.25rem; max-width: min(29rem, calc(100% - 2rem)); }
dialog::backdrop { background: #0008; }
dialog input { display: block; width: 100%; font: inherit; margin-bottom: .5rem; }
.article-share-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .75rem; }
</style>
