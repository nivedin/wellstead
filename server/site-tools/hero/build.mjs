/**
 * Makes the hero's two files: public/site/hero.js (main.js, three.js and the app's own motion solver, in one module)
 * and public/site/hero-body.bin (pack.mjs). Then the stills, node site-tools/hero/stills.mjs, if the look changed,
 * and node site-tools/hash.mjs. Uses the esbuild and three of site-tools/media (npm ci there).
 *
 *   node site-tools/hero/build.mjs [--sizes]
 */
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { pack } from './pack.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MEDIA = join(HERE, '../media');
const APP = join(HERE, '../../..');
const OUT = join(HERE, '../../public/site');
const esbuild = createRequire(join(MEDIA, 'package.json'))('esbuild');
const NAMES = ['Squat (Barbell)', 'Overhead Press (Barbell)', 'Deadlift (Barbell)'];

const app = {
  name: 'app',
  setup(b) {
    b.onResolve({ filter: /^@\// }, (a) => b.resolve(`./${a.path.slice(2)}`, { resolveDir: join(APP, 'src'), kind: a.kind }));
    b.onResolve({ filter: /^three(\/.*)?$/ }, (a) => (a.resolveDir === MEDIA ? undefined : b.resolve(a.path, { resolveDir: MEDIA, kind: a.kind })));
    b.onResolve({ filter: /^hero:lifts$/ }, () => ({ path: 'lifts', namespace: 'hero' }));
    b.onLoad({ filter: /.*/, namespace: 'hero' }, () => ({ contents: lifts, loader: 'js' }));
  },
};
const shared = { bundle: true, format: 'esm', tsconfigRaw: {}, define: { 'process.env.EXPO_OS': '"ios"' }, logLevel: 'warning', plugins: [app] };

// The three lifts' clips and the muscles each works, taken out of the app here so the page needn't carry its library.
let lifts = '';
const picked = await esbuild.build({
  ...shared,
  platform: 'node',
  write: false,
  stdin: {
    resolveDir: HERE,
    contents: `import { exerciseLibrary } from '@/db/exercise-library';
import { exerciseClip } from '@/lib/exercise-clips';
import { rigBones } from '@/lib/motion/solver';
import { bodyMuscles, exerciseMuscles } from '@/lib/muscle-progress';
export const head = rigBones.findIndex((bone) => bone.name === 'head');
export const lifts = ${JSON.stringify(NAMES)}.map((name) => {
  const worked = exerciseMuscles(name, exerciseLibrary.find((e) => e.name === name).muscle);
  const heat = Array(24).fill(0);
  bodyMuscles.forEach((m, i) => { heat[i + 1] = (worked.find((w) => w.muscle === m)?.sets ?? 0) / worked[0].sets; });
  return { clip: exerciseClip(name), heat };
});`,
  },
});
const got = await import(`data:text/javascript;base64,${Buffer.from(picked.outputFiles[0].contents).toString('base64')}`);
if (got.head < 0 || got.lifts.some((l) => !l.clip)) throw new Error('The app has no head bone, or no clip for a lift');
const json = JSON.stringify(got.lifts);
if (!isDeepStrictEqual(JSON.parse(json), got.lifts)) throw new Error('A clip holds something JSON can’t');
lifts = `export const LIFTS = ${json};`;

const built = await esbuild.build({
  ...shared,
  entryPoints: [join(HERE, 'main.js')],
  outfile: join(OUT, 'hero.js'),
  minify: true,
  target: ['chrome110', 'safari16.4', 'firefox115'],
  metafile: true,
  // Its licence: public/licenses/three.txt.
  legalComments: 'none',
  banner: { js: '/* three.js: /licenses/three.txt */' },
});
if (process.argv.includes('--sizes')) {
  const [out] = Object.values(built.metafile.outputs);
  for (const [name, { bytesInOutput }] of Object.entries(out.inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput).slice(0, 14)) console.log(bytesInOutput, name);
}
const body = pack(readFileSync(join(APP, 'assets/body/body.bin')), got.head);
writeFileSync(join(OUT, 'hero-body.bin'), body);
writeFileSync(join(OUT, '../licenses/three.txt'), readFileSync(join(MEDIA, 'node_modules/three/LICENSE')));
console.log(`hero.js ${readFileSync(join(OUT, 'hero.js')).length} bytes, hero-body.bin ${body.length} bytes`);
