/**
 * Draws the share image, public/site/og.jpg (1200 × 630), from og.html in headless Chrome: the hero in one picture.
 *
 *   node site-tools/og.mjs      then node site-tools/hash.mjs, which names it by its content
 *
 * og.html names the site's files (the font, the mark) by their plain names. This serves server/ to Chrome and finds
 * each one under its hashed name once hash.mjs has run. The JPEG takes the best quality, in steps of 2 down from 92,
 * that keeps it under MAX_BYTES. Needs Google Chrome (CHROME names another).
 */
import { Buffer } from 'node:buffer';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { launch } from './media/cdp.mjs';

const SERVER = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(SERVER, 'public/site/og.jpg');
const WIDTH = 1200;
const HEIGHT = 630;
const MAX_BYTES = 150_000;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isFile = (file) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};
const list = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

/** The file a path names under server/, or the one hash.mjs renamed it to: inter.woff2 → inter.1a2b3c4d.woff2. */
function find(path) {
  const file = resolve(SERVER, `.${decodeURIComponent(path)}`);
  if (!file.startsWith(SERVER.endsWith(sep) ? SERVER : SERVER + sep)) return null;
  if (isFile(file)) return file;
  const ext = extname(file);
  const hashed = new RegExp(`^${escape(basename(file, ext))}\\.[0-9a-f]{8}${escape(ext)}$`);
  const name = list(dirname(file)).find((n) => hashed.test(n));
  return name ? join(dirname(file), name) : null;
}

const server = http.createServer((req, res) => {
  const file = find(new URL(req.url, 'http://og').pathname);
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const { port } = server.address();

const profile = mkdtempSync(join(tmpdir(), 'wellstead-og-'));
const chrome = await launch(profile);
try {
  await chrome.open(`http://127.0.0.1:${port}/site-tools/og.html`, { width: WIDTH, height: HEIGHT });
  const state = await chrome.evaluate(`(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    return {
      font: [...document.fonts].map((f) => f.status),
      images: [...document.images].map((img) => [img.getAttribute('src'), img.naturalWidth]),
      size: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    };
  })()`);
  const missing = state.images.filter(([, width]) => !width).map(([src]) => src);
  if (missing.length || !state.font.length || state.font.some((s) => s !== 'loaded')) {
    throw new Error(`og.html didn't load: images ${JSON.stringify(state.images)}, font ${JSON.stringify(state.font)}`);
  }
  if (state.size[0] !== WIDTH || state.size[1] !== HEIGHT) throw new Error(`og.html is ${state.size.join(' × ')}`);
  if (chrome.errors.length) throw new Error(`og.html: ${JSON.stringify(chrome.errors)}`);

  let jpeg;
  let quality;
  for (quality = 92; quality >= 50; quality -= 2) {
    const { data } = await chrome.page('Page.captureScreenshot', {
      format: 'jpeg',
      quality,
      clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
      captureBeyondViewport: false,
      fromSurface: true,
    });
    jpeg = Buffer.from(data, 'base64');
    if (jpeg.length <= MAX_BYTES) break;
  }
  if (jpeg.length > MAX_BYTES) throw new Error(`og.jpg is ${jpeg.length} bytes even at quality ${quality + 2}`);

  // A copy hash.mjs named before is the old picture: the new one takes its place, and hash.mjs names it again.
  const dir = dirname(OUT);
  for (const name of readdirSync(dir)) if (/^og\.[0-9a-f]{8}\.jpg$/.test(name)) unlinkSync(join(dir, name));
  writeFileSync(OUT, jpeg);
  console.log(`public/site/og.jpg: ${WIDTH} × ${HEIGHT}, JPEG quality ${quality}, ${jpeg.length} bytes. Now run node site-tools/hash.mjs.`);
} finally {
  await chrome.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
