/**
 * Draws the lifters of the workout's table and of Profile's lifts, and packs them: `assets/table/` and
 * `src/components/table/art.ts`.
 *
 *   node scripts/one/table.mjs [part of a name, as in "dark/lifter-plank"]
 *
 * It opens `table.ts` in a Chrome without a window, which draws each picture with the app's own studio and hands it
 * back. Needs Google Chrome (or CHROME, the path of one) and `cwebp` (brew install webp). With a part of a name only
 * those pictures are drawn, and the rest stay as they are.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { build } from 'esbuild';

const app = join(import.meta.dirname, '../..');
const assets = join(app, 'assets/table');
const list = join(app, 'src/components/table/art.ts');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const only = process.argv[2] ?? '';
const work = mkdtempSync(join(tmpdir(), 'table-pictures-'));

// The lifters are cut from wider pictures than the app draws: some of them reach past the sides of its stage.
const wide = {
  name: 'wide',
  setup(b) {
    b.onLoad({ filter: /lib\/one\/scenes\.ts$/ }, ({ path }) => ({
      contents: readFileSync(path, 'utf8').replace('export const BLEED = 40;', 'export const BLEED = 200;'),
      loader: 'ts',
    }));
  },
};
await build({
  absWorkingDir: app,
  entryPoints: [join(import.meta.dirname, 'table.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  outfile: join(work, 'table.js'),
  alias: { '@': join(app, 'src') },
  loader: { '.json': 'json', '.webp': 'dataurl' },
  logLevel: 'warning',
  plugins: [wide],
});

/** Every picture there is, by its name: where it sits. What isn't drawn this time is read from the list. */
const places = new Map();
if (only && existsSync(list)) {
  let side = '';
  for (const line of readFileSync(list, 'utf8').split('\n')) {
    side = line.match(/^export const (\w+) = \{/)?.[1] ?? side;
    const [, name, box] = line.match(/^ {2}'?([\w-]+)'?: at\(require\([^)]+\), ([^)]+)\)/) ?? [];
    if (name) places.set(`${side}/${name}`, box.split(', ').map(Number));
  }
} else rmSync(assets, { recursive: true, force: true });

const page = '<!doctype html><meta charset="utf-8"><script src="table.js"></script>';
const body = async (request) => {
  const parts = [];
  for await (const part of request) parts.push(part);
  return Buffer.concat(parts);
};
const drawn = new Promise((resolve, reject) => {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/save') {
      const name = url.searchParams.get('name');
      const png = join(work, 'picture.png');
      writeFileSync(png, Buffer.from(String(await body(request)).split(',')[1], 'base64'));
      const file = join(assets, `${name}.webp`);
      mkdirSync(dirname(file), { recursive: true });
      // The lifters are small and there are many of them; a rep is over in under a second.
      const how = name.startsWith('mask/') ? ['-near_lossless', '60'] : name.includes('/rep-') ? ['-q', '45', '-alpha_q', '50'] : name.includes('/lifter-') ? ['-q', '78', '-alpha_q', '90'] : name.includes('/large-') ? ['-q', '80', '-alpha_q', '90'] : ['-q', '88', '-alpha_q', '92'];
      execFileSync('cwebp', ['-quiet', ...how, '-m', '6', '-sharp_yuv', png, '-o', file]);
      places.set(name, url.searchParams.get('box').split(',').map((v) => Math.round(v * 100) / 100));
      process.stdout.write(`${name}\n`);
    } else if (url.pathname === '/done') resolve();
    else if (url.pathname === '/failed') reject(new Error(String(await body(request))));
    else if (url.pathname === '/table.js') return response.end(readFileSync(join(work, 'table.js')));
    else if (url.pathname === '/body.bin') return response.end(readFileSync(join(app, 'assets/body/body.bin')));
    else if (url.pathname === '/') return response.setHeader('content-type', 'text/html').end(page);
    response.end();
  });
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    const window = spawn(
      chrome,
      ['--headless=new', `--user-data-dir=${join(work, 'chrome')}`, '--no-first-run', '--disable-extensions', '--force-color-profile=srgb', `http://127.0.0.1:${port}/?only=${encodeURIComponent(only)}`],
      { stdio: 'ignore' },
    );
    window.on('error', reject);
    drawn.finally(() => {
      window.kill();
      server.close();
      server.closeAllConnections();
    }).catch(() => {});
  });
});
await drawn;
rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

const sides = [...new Set([...places.keys()].map((name) => name.split('/')[0]))];
const lines = sides.map((side) => {
  const own = [...places].filter(([name]) => name.startsWith(`${side}/`)).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
  return `export const ${side} = {\n${own.map(([name, box]) => `  '${name.split('/')[1]}': at(require('../../../assets/table/${name}.webp'), ${box.join(', ')}),`).join('\n')}\n};\n`;
});
mkdirSync(dirname(list), { recursive: true });
writeFileSync(
  list,
  `/**
 * The lifters of the workout's table and of Profile's lifts, and where each sits on the 390 × 844 stage: x, y, width and
 * height. Written by \`scripts/one/table.mjs\`; the muscles are burgundy's, for \`accentMatrix\` to turn.
 */
const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });

${lines.join('\n')}`,
);
const files = readdirSync(assets, { recursive: true }).filter((name) => name.endsWith('.webp'));
console.log(`${files.length} pictures`);
