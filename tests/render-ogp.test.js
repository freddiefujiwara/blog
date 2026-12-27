import { describe, expect, it } from 'vitest';
import { OGP_HEIGHT, OGP_WIDTH, ogpFontSize, renderOgpImage } from '../scripts/render-ogp.mjs';

const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

describe('ogpFontSize', () => {
  it('短いタイトルほど大きく、長いタイトルほど小さくする', () => {
    expect(ogpFontSize('ブログ')).toBe(80);
    expect(ogpFontSize('あ'.repeat(16))).toBe(66);
    expect(ogpFontSize('あ'.repeat(25))).toBe(56);
    expect(ogpFontSize('あ'.repeat(40))).toBe(48);
    expect(ogpFontSize('Behind the Scenes of Website Operation')).toBe(56);
  });
});

describe('renderOgpImage', () => {
  it.each([
    ['日本語', 'サイト運営の裏側：4つのAIで20タスクを完遂。Yuseさんへの実験結果'],
    ['英語', 'Behind the Scenes of Website Operation: 20 Tasks Completed with 4 AIs'],
    ['中国語', '网站运营幕后：4个AI完成了20项任务。给Yuse的实验结果']
  ])('%sタイトルを1200x630のPNGに描画する', async (_lang, title) => {
    const png = await renderOgpImage(title);
    expect(png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)).toBe(true);
    expect(png.readUInt32BE(16)).toBe(OGP_WIDTH);
    expect(png.readUInt32BE(20)).toBe(OGP_HEIGHT);
    expect(png.length).toBeGreaterThan(10000);
  });
});
