// Render a per-article OGP image (1200x630 PNG) locally, in the same
// process that generates the article shells. This replaces the old
// ogp-png-gas call: that GAS web app spent the shared daily UrlFetch
// quota on every new title, so on busy days new articles silently fell
// back to the site-wide image. Rendering here (satori + resvg, both
// devDependencies) needs no network and no quota.
//
// The background photo is embedded as base64 in ogp-background.mjs
// (the text-free version of the site-wide OGP photo) so the renderer
// has no file or network dependency beyond the bundled fonts.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { OGP_BACKGROUND_JPEG_BASE64 } from './ogp-background.mjs';

export const OGP_WIDTH = 1200;
export const OGP_HEIGHT = 630;

// Bump when the design changes so cached images are re-rendered.
// generate-article-shells mixes this into its render cache key.
export const OGP_RENDERER_ID = 'actions-satori-v1';

const FONT_FILES = [
  { name: 'Noto Sans JP', weight: 700, path: '@expo-google-fonts/noto-sans-jp/700Bold/NotoSansJP_700Bold.ttf' },
  { name: 'Noto Sans JP', weight: 400, path: '@expo-google-fonts/noto-sans-jp/400Regular/NotoSansJP_400Regular.ttf' },
  { name: 'Noto Sans SC', weight: 700, path: '@expo-google-fonts/noto-sans-sc/700Bold/NotoSansSC_700Bold.ttf' }
];

let fontsPromise;
const loadFonts = () => {
  fontsPromise ??= (async () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules');
    return Promise.all(
      FONT_FILES.map(async ({ name, weight, path }) => ({
        name,
        weight,
        style: 'normal',
        data: await readFile(join(root, path))
      }))
    );
  })();
  return fontsPromise;
};

// Rough display width: full-width characters count 1, others 0.55.
// The title text is already capped by ogpTitleText, so a few size
// steps keep it inside three lines without measuring glyphs.
const displayWidth = (text) =>
  [...text].reduce(
    (sum, ch) => sum + (/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/.test(ch) ? 1 : 0.55),
    0
  );

export const ogpFontSize = (text) => {
  const width = displayWidth(text);
  if (width <= 12) return 80;
  if (width <= 20) return 66;
  if (width <= 30) return 56;
  return 48;
};

const el = (type, style, children) => ({ type, props: { style, children } });

export const renderOgpImage = async (title) => {
  const fonts = await loadFonts();
  const svg = await satori(
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        width: OGP_WIDTH,
        height: OGP_HEIGHT,
        backgroundImage: `url(data:image/jpeg;base64,${OGP_BACKGROUND_JPEG_BASE64})`,
        backgroundSize: `${OGP_WIDTH}px ${OGP_HEIGHT}px`,
        fontFamily: 'Noto Sans JP, Noto Sans SC',
        color: '#ffffff'
      },
      [
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            flexGrow: 1,
            backgroundColor: 'rgba(8, 16, 36, 0.38)',
            padding: '48px 72px 28px'
          },
          [
            el(
              'div',
              {
                display: 'flex',
                flexGrow: 1,
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                fontSize: ogpFontSize(title),
                fontWeight: 700,
                lineHeight: 1.35
              },
              title
            ),
            el(
              'div',
              { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' },
              [
                el('div', { display: 'flex', flexDirection: 'column' }, [
                  el(
                    'div',
                    { display: 'flex', alignItems: 'center', fontSize: 22, letterSpacing: 4 },
                    [
                      el('div', { width: 56, height: 6, backgroundColor: '#ff7a1a', marginRight: 14 }),
                      'KAWAGUCHI'
                    ]
                  ),
                  el('div', { fontSize: 44, fontWeight: 700, lineHeight: 1.25 }, '藤原史和'),
                  el('div', { fontSize: 24 }, '川口を歩くQAエンジニア')
                ]),
                el('div', { fontSize: 24 }, 'freddiefujiwara.com/blog')
              ]
            )
          ]
        )
      ]
    ),
    { width: OGP_WIDTH, height: OGP_HEIGHT, fonts }
  );
  return Buffer.from(new Resvg(svg).render().asPng());
};

// CLI: node scripts/render-ogp.mjs <title> <output.png>
// Used by the workflow for the site-wide dist/ogp.png (title ブログ).
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const [title, output] = process.argv.slice(2);
  if (!title || !output) {
    console.error('Usage: node scripts/render-ogp.mjs <title> <output.png>');
    process.exit(1);
  }
  const { writeFile } = await import('node:fs/promises');
  await writeFile(output, await renderOgpImage(title));
}
