/**
 * Draws the hero's still in every accent, public/site/media/hero-<accent>.webp: the dust's first moment, on black, at
 * .hero-still's size at 2x. The page screens it over the hero's light. Run after build.mjs; needs Google Chrome and
 * cwebp. Then node site-tools/og.mjs, whose picture it is too, and node site-tools/hash.mjs.
 *
 *   node site-tools/hero/stills.mjs
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { launch } from '../media/cdp.mjs';
import { ACCENTS } from '../site.mjs';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '../../public/site');
const [STAGE, WIDTH, HEIGHT] = [520, 640, 700]; // .hero-stage's shape and .hero-still's, wider for the bar, in site.css
const PAGE = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}canvas,div{position:absolute;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px}div{left:${(WIDTH - STAGE) / 2}px;width:${STAGE}px}</style><canvas></canvas><div></div>
<script type="module">import { start } from '/hero.js'; const box = document.querySelector('div');
window.ready = (async () => { window.dust = await start({ canvas: document.querySelector('canvas'), hero: document.body, stage: box, body: '/hero-body.bin', accent: 'burgundy', manual: true }); return true; })();</script>`;
/** A file of public/site, under its plain name or the one hash.mjs gave it. */
const named = (plain) => {
  const [stem, ext] = plain.split(/(?=\.[a-z]+$)/);
  const names = readdirSync(SITE);
  return names.includes(plain) ? plain : names.find((n) => new RegExp(`^${stem}\\.[0-9a-f]{8}\\${ext}$`).test(n));
};
const server = http.createServer((req, res) => {
  if (req.url === '/') return res.setHeader('content-type', 'text/html').end(PAGE);
  const name = named(req.url.slice(1));
  if (!name) return res.writeHead(404).end();
  res.setHeader('content-type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream').end(readFileSync(join(SITE, name)));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'hero-stills-')));
const chrome = await launch(join(temp, 'chrome'));
try {
  await chrome.open(`http://127.0.0.1:${server.address().port}/`, { width: WIDTH, height: HEIGHT, scale: 2 });
  await chrome.evaluate('window.ready');
  for (const accent of ACCENTS) {
    // Drawn and read in the same task: the canvas keeps nothing after it.
    const png = await chrome.evaluate(`(() => { dust.setAccent('${accent}'); dust.test.colour(); dust.test.render(); return document.querySelector('canvas').toDataURL('image/png'); })()`);
    const file = join(temp, `${accent}.png`);
    writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
    const out = join(SITE, 'media', `hero-${accent}.webp`);
    execFileSync('cwebp', ['-quiet', '-q', '72', '-m', '6', '-sharp_yuv', file, '-o', out]);
    console.log(`hero-${accent}.webp ${statSync(out).size} bytes`);
  }
  if (chrome.errors.length) throw new Error(JSON.stringify(chrome.errors));
} finally {
  await chrome.close();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}
