/**
 * Makes the story's files: public/site/story.js (story.js, scenes.js and the app's own arithmetic, in one module) and
 * the pictures in public/site/story: art.py's larger ones, or the app's. Then node site-tools/hash.mjs. Uses the esbuild of site-tools/media (npm ci
 * there). The hero's pictures are hero.py's.
 *
 *   node site-tools/story/build.mjs
 */
import { Buffer } from 'node:buffer';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '../../..');
const OUT = join(HERE, '../../public/site');
const esbuild = createRequire(join(HERE, '../media/package.json'))('esbuild');

let art = '';
const app = {
  name: 'app',
  setup(b) {
    b.onResolve({ filter: /^@\// }, (a) => b.resolve(`./${a.path.slice(2)}`, { resolveDir: join(APP, 'src'), kind: a.kind }));
    b.onResolve({ filter: /^story:art$/ }, () => ({ path: 'art', namespace: 'story' }));
    b.onLoad({ filter: /.*/, namespace: 'story' }, () => ({ contents: art, loader: 'js' }));
  },
};
const shared = { bundle: true, format: 'esm', tsconfigRaw: {}, define: { 'process.env.EXPO_OS': '"ios"' }, logLevel: 'warning', plugins: [app] };

// The app's pictures the story draws, and where each sits on its stage. Their addresses are written out for hash.mjs.
const listed = await esbuild.build({
  ...shared,
  platform: 'node',
  write: false,
  loader: { '.webp': 'empty' },
  stdin: { resolveDir: HERE, contents: `export { dark } from '@/components/one/art';` },
});
const { dark } = await import(`data:text/javascript;base64,${Buffer.from(listed.outputFiles[0].contents).toString('base64')}`);
const DRAWN = /^(bench-\d+|(near|far)-(kg-(?!1_25).+|sleeve)|front-[01]|seat-cold-0|seat-hot-1)$/;
const MASKS = ['front-0', 'front-1', 'front-2', 'seat-0', 'seat-1'];
mkdirSync(join(OUT, 'story'), { recursive: true });
const places = {};
for (const [name, { x, y, width, height }] of Object.entries(dark).filter(([n]) => DRAWN.test(n))) {
  const own = join(HERE, `art/${name}.webp`);
  copyFileSync(existsSync(own) ? own : join(APP, `assets/one/dark/${name}.webp`), join(OUT, `story/${name}.webp`));
  places[name] = { src: `/site/story/${name}.webp`, at: [x, y, width, height] };
}
for (const name of MASKS) {
  copyFileSync(join(APP, `assets/one/mask/${name}.webp`), join(OUT, `story/mask-${name}.webp`));
  places[`mask-${name}`] = { src: `/site/story/mask-${name}.webp` };
}
art = `export const ART = ${JSON.stringify(places)};`;

await esbuild.build({
  ...shared,
  entryPoints: [join(HERE, 'story.js')],
  outfile: join(OUT, 'story.js'),
  minify: true,
  target: ['chrome110', 'safari16.4', 'firefox115'],
});
console.log(`story.js ${readFileSync(join(OUT, 'story.js')).length} bytes`);
