// Renders the site's 3D media from the app's own scene code, exactly, in every accent, so the site shows the
// body as the app draws it. Also fits the colour matrices that turn the site's burgundy stills (the phone
// screens and share cards) to the other accents, leaving every grey alone.
//
//   cd server/site-tools/media && npm ci && node render.mjs [--rev 387dcf8 | --app <checkout>] [--accents <names>]
//                                                          [--only <parts>] [--check <dir>] [--jobs <n>]
//
//   --rev      the app revision to render (default 387dcf8, build 7); its src/, assets/body/ and lockfile come
//              out with git archive into a temporary folder
//   --app      an app checkout to render instead; its files are copied, never written to
//   --accents  some of the app's accents, comma-separated (default: all of them)
//   --only     some of: hero, howto, lifts, card, og, filters (default: all but hero and og, which the site no longer
//              shows: its hero is site-tools/hero)
//   --check    a folder for check images, and the hero's stage-edge check: the page's hero, with the accent
//              variables of public/site/site*.css and hero-light.css, screenshotted in Chrome at 1x and 2x
//   --jobs     encodes run side by side (default 3)
//
// It bundles the app's clip-scene.ts and body-scene.ts with esbuild, patched in the bundle only (no frame
// cap, the framing pulled back and raised from the app's own fit, a transparent clear), and drives them in
// headless Chrome on a manual clock, so frame i is exactly i/60 s into the rep. Writes, under plain names
// that site-tools/hash.mjs then names by content:
//   public/site/media/hero-<view>-<accent>.{webm,mp4,webp}    the hero rep, the accent's light baked in
//   public/site/media/howto-<view>-<accent>.{webm,mp4,webp}   the How-To rep on the stage card
//   public/site/media/lift-<slug>-<accent>.webp               the strip's stills, transparent
//   public/site/media/body-card-<accent>.webp                 the colour section's body, transparent
//   site-tools/og-body.webp (burgundy, for og.html), site-tools/media.json, site-tools/accent-filters.json
//   and site-tools/still-filters.svg.
// Needs ffmpeg (libx264, libsvtav1), cwebp and Google Chrome. The same inputs, hero-light.css included, make
// the same bytes on the same machine.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { CHROME, launch } from './cdp.mjs';
import { applyMatrix, chroma, deltaE, fitMatrix, GREYS, hexToRgb, matrixValues, oklab, over as overColour, rgbToHex, SPACES, svgFilter } from './colour.mjs';
import { avcCodecs, bodyReference, CODEC_NOTE, decode, decodedFrame, encodeAv1, encodeWithin, FPS, lossless, queue, savePng, webp } from './encode.mjs';
import { PAGE_ENTRY } from './page-entry.mjs';
import { alphaOf, compare, extent, over, straight } from './pixels.mjs';

const TOOL = path.dirname(fileURLToPath(import.meta.url));
const SITE_TOOLS = path.resolve(TOOL, '..');
const SERVER = path.resolve(TOOL, '../..');
const PUBLIC = path.join(SERVER, 'public');
const OUT = path.join(PUBLIC, 'site/media');
const SCREENS = path.join(PUBLIC, 'site/screens');
const LIGHT_CSS = path.join(SITE_TOOLS, 'hero-light.css');
const MEDIA_JSON = path.join(SITE_TOOLS, 'media.json');
const FILTERS_JSON = path.join(SITE_TOOLS, 'accent-filters.json');
const FILTERS_SVG = path.join(SITE_TOOLS, 'still-filters.svg');
/** The share image's body, beside og.html, which draws public/site/og.jpg from it; no page shows it itself. */
const OG_BODY = path.join(SITE_TOOLS, 'og-body.webp');

/** Build 7, which shipped as 1.2.0. */
const DEFAULT_REV = '387dcf8';
const PARTS = ['hero', 'howto', 'lifts', 'card', 'og', 'filters'];
/** Sizes on the approved desktop board, Site-Desktop.dc.html, in CSS pixels. */
const BOARD = {
  hero: {
    width: 520,
    height: 520,
    measured: 'header .rep: 520 × 560 at (800, 204); its controls sit 520 below its top, so the stage is the square 520 × 520 above them',
  },
  howto: { width: 720, height: 626, measured: '#howto stage card: 720 × 626, #0B0B0D, its glow 600 × 520 at (60, 300), var(--left) at 0.3' },
  lift: { width: 200, height: 200, measured: '.lift-img: 200 × 200, #0B0B0D, the image object-fit: contain' },
  bodyCard: { width: 128, height: 292.4, measured: '.unc-body: 128 wide in the 380 × 400 Up Next card, 292.4 tall from its image' },
};
/** The page shows everything at twice the board's size. */
const SCALE = 2;
const HOWTO_CARD = '#0B0B0D';
const BUDGET = { hero: 700_000, howto: 600_000 };
/** The views the site offers, as the clip names them. */
const SITE_VIEWS = ['q', 'side', 'top'];
const HERO_CLIP = 'Bench Press (Barbell)';
/**
 * Where the body may go in each picture, as shares of its width and height. The app frames everything a rep
 * reaches (body, equipment and cables, across the whole rep) inside a band; these bands are the site's, and
 * each view is then measured as drawn and brought in or out to fill its box. The hero clears its stage's
 * feathered edge (hero-light.css fades the video's outer 7%). The How-To clears the chips above and the
 * controls below. A still fills its tile with the whole rep's reach, so the floor stays put whatever the
 * moment.
 */
const SAFE = {
  hero: { left: 0.09, top: 0.09, right: 0.91, bottom: 0.91 },
  howto: { left: 0.115, top: 0.12, right: 0.885, bottom: 0.85 },
  still: { left: 0.06, top: 0.06, right: 0.94, bottom: 0.94 },
  og: { left: 0.04, top: 0.04, right: 0.96, bottom: 0.96 },
};
/** Measured at this width, the same aspect. */
const MEASURE_WIDTH = 360;
/**
 * The strip, in order: each clip by the exercise the app shows it for (exercise-clips.ts; where several share
 * a clip, the plainest name), its still's view, and the moment, chosen by looking: `far` is the far end of the
 * movement, `start` its start, a number that share of the way through the first move, and `back` that share
 * of the way back.
 */
const STRIP = [
  { clip: 'bench_press', name: 'Bench Press (Barbell)', view: 'q', at: 0.5 },
  { clip: 'squat', name: 'Squat (Barbell)', view: 'q', at: 'far' },
  { clip: 'pull_up', name: 'Pull-Up', view: 'q', at: 'far' },
  { clip: 'chest_fly_db', name: 'Chest Fly (Dumbbell)', view: 'q', at: 0.5 },
  { clip: 'deadlift', name: 'Deadlift (Barbell)', view: 'q', at: 0.3 },
  { clip: 'lat_pulldown', name: 'Lat Pulldown (Cable)', view: 'side', at: 'far' },
  { clip: 'hip_thrust', name: 'Hip Thrust (Barbell)', view: 'q', at: 'far' },
  { clip: 'overhead_press', name: 'Overhead Press (Barbell)', view: 'q', at: 'far' },
  { clip: 'leg_press', name: 'Leg Press (Machine)', view: 'side', at: 0.5 },
  { clip: 'lateral_raise', name: 'Lateral Raise (Dumbbell)', view: 'front', at: 'far' },
  { clip: 'triceps_pushdown', name: 'Triceps Pushdown (Cable)', view: 'side', at: 0.3 },
  { clip: 'bent_over_row', name: 'Bent-Over Row (Barbell)', view: 'q', at: 'far' },
  { clip: 'bulgarian_split_squat', name: 'Bulgarian Split Squat (Dumbbell)', view: 'side', at: 'far' },
  { clip: 'bicep_curl', name: 'Bicep Curl (Dumbbell)', view: 'q', at: 0.5 },
];
const OG_SIZE = 1200;
/**
 * The Up Next body's file, for a 3x screen where it is widest: site.css shows it 132 px wide on a phone (128 from 600
 * up), so 396 px, at the board's shape (BOARD.bodyCard).
 */
const BODY_CARD = { cssWidth: 132, scale: 3 };

// ---------------------------------------------------------------------------------------------------
// Small helpers

function parseArgs(argv) {
  const args = { rev: DEFAULT_REV, app: null, only: null, accents: null, check: null, jobs: '3' };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    if (!(key in args) || i + 1 >= argv.length) throw new Error(`Unknown option ${argv[i]}: see the top of render.mjs`);
    args[key] = argv[++i];
  }
  args.only = new Set(args.only ? args.only.split(',') : PARTS.filter((part) => part !== 'hero' && part !== 'og'));
  for (const part of args.only) if (!PARTS.includes(part)) throw new Error(`--only takes some of ${PARTS.join(', ')}`);
  args.accents = args.accents ? args.accents.split(',') : null;
  args.jobs = Math.max(1, Number(args.jobs) || 1);
  return args;
}

/** Free space where we write. Stops below 5 GB: the intermediates waiting for an encoder take room. */
function checkDisk(dir) {
  const line = execFileSync('df', ['-k', dir], { encoding: 'utf8' }).trim().split('\n').pop().split(/\s+/);
  const free = Number(line[3]) * 1024;
  if (free < 5e9) throw new Error(`Only ${(free / 1e9).toFixed(2)} GB free on the disk: stopping`);
  return free;
}

const dim = (color, share) =>
  '#' + [1, 3, 5].map((at) => Math.round(parseInt(color.slice(at, at + 2), 16) * share).toString(16).padStart(2, '0')).join('').toUpperCase();

/** The two looks, with body-look.ts's formulas at the rendered revision (checked in `checkApp`). */
export const looks = {
  /** useBodyLook, dark: the How-To's. */
  howto: (accent) => ({ clay: '#44444A', accent: accent.dark, background: HOWTO_CARD, lift: 0.5 }),
  /** useGradientBodyLook: the body on the accent's lights. */
  gradient: (accent) => ({ clay: dim(accent.gradient.left, 0.42), accent: '#EDEDED', background: accent.gradient.base, lift: 0.5 }),
};
const lookOf = { hero: looks.gradient, howto: looks.howto };

/** The page's accent custom properties (site.css's names), from the app's accents. */
const accentCss = (accents) =>
  Object.entries(accents)
    .map(
      ([id, a]) =>
        `[data-accent="${id}"] { --accent: ${a.dark}; --base: ${a.gradient.base}; --left: ${a.gradient.left}; --right: ${a.gradient.right}; --low: ${a.gradient.low}; --fill: ${a.light}; }`,
    )
    .join('\n');

/** The accent rules of the page's own stylesheet, public/site/site*.css: { file, css, values: { accent: { '--left': … } } }. */
function siteAccents() {
  const dir = path.join(PUBLIC, 'site');
  const file = readdirSync(dir)
    .filter((f) => /^site(\.[0-9a-f]{8})?\.css$/.test(f))
    .sort((a, b) => a.length - b.length)[0];
  if (!file) throw new Error(`No site.css in ${dir}`);
  const text = readFileSync(path.join(dir, file), 'utf8');
  const values = {};
  const rules = [];
  for (const match of text.matchAll(/\[data-accent="([a-z]+)"\]\s*\{([^}]*)\}/g)) {
    const props = {};
    for (const [, name, value] of match[2].matchAll(/(--[a-z-]+):\s*([^;]+);/g)) props[name] = value.trim();
    values[match[1]] = props;
    // The colours only: after this pass no filter touches the 3D media.
    const colours = Object.entries(props).filter(([name]) => !name.startsWith('--filter'));
    rules.push(`[data-accent="${match[1]}"] { ${colours.map(([n, v]) => `${n}: ${v};`).join(' ')} }`);
  }
  return { file: `public/site/${file}`, css: rules.join('\n'), values };
}

// ---------------------------------------------------------------------------------------------------
// The app's source, checked and bundled

async function appSource(args, work) {
  const dir = path.join(work, 'app');
  await fs.mkdir(dir);
  const parts = ['src', 'assets/body', 'package.json', 'package-lock.json'];
  if (args.app) {
    const from = path.resolve(args.app);
    let rev = null;
    try {
      rev = execFileSync('git', ['-C', from, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
      if (execFileSync('git', ['-C', from, 'status', '--porcelain', 'src', 'assets/body'], { encoding: 'utf8' }).trim()) rev += ' (with changes)';
    } catch {}
    for (const part of parts) {
      if (!existsSync(path.join(from, part))) throw new Error(`${from} has no ${part}`);
      await fs.cp(path.join(from, part), path.join(dir, part), { recursive: true });
    }
    return { dir, rev };
  }
  const top = execFileSync('git', ['-C', TOOL, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const rev = execFileSync('git', ['-C', top, 'rev-parse', `${args.rev}^{commit}`], { encoding: 'utf8' }).trim();
  const tar = execFileSync('git', ['-C', top, 'archive', rev, ...parts], { maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  return { dir, rev };
}

/** Fails if the app no longer draws its looks, or frames its clips, the way `looks` and the patches assume. */
function checkApp(dir) {
  const read = (file) => {
    if (!existsSync(path.join(dir, file))) throw new Error(`${dir} has no ${file}: render a revision with the How-To clips and their framing (20013d4 or later)`);
    return readFileSync(path.join(dir, file), 'utf8');
  };
  const need = (file, ...texts) => {
    const text = read(file);
    for (const t of texts) if (!text.includes(t)) throw new Error(`${file} no longer has \`${t}\`: check render.mjs against it`);
  };
  need(
    'src/components/body/body-look.ts',
    "clay: scheme === 'dark' ? '#44444A'",
    'accent: c.accent as string',
    "lift: scheme === 'dark' ? 0.5",
    "({ clay: dim(gradient.left, 0.42), accent: '#EDEDED', background: gradient.base, lift: 0.5 })",
    'Math.round(parseInt(color.slice(at, at + 2), 16) * share)',
  );
  need('src/constants/theme.ts', 'accent: onDark,');
  need(
    'src/components/body/exercise-demo.tsx',
    'const look = useBodyLook();',
    'heat: (worked.find((w) => w.muscle === muscle)?.sets ?? 0) / most,',
    'faded: false,',
    'createClipScene(gl, data, clip, band)',
    'next.setLook(latest.current.look, latest.current.tints, true);',
  );
  need('src/app/exercise/[id].tsx', 'exerciseMuscles(exercise.name, exercise.muscle)');
  need('src/components/body/body-figure.tsx', 'const SUPERSAMPLE = 2;', 'facingWorked(shares)');
  // The three this folder pins must be the app's.
  const lock = JSON.parse(read('package-lock.json'));
  const appThree = lock.packages?.['node_modules/three']?.version;
  const ours = JSON.parse(readFileSync(path.join(TOOL, 'node_modules/three/package.json'), 'utf8')).version;
  if (appThree !== ours) throw new Error(`The app uses three ${appThree}; this folder has ${ours}: pin it in package.json`);
  return { three: ours };
}

/** Changes made to the app's code in the bundle only. Each must match exactly once. */
const PATCHES = {
  'src/components/body/clip-scene.ts': [
    // Every frame we ask for is drawn: the app caps a clip at 30 a second, 60 while the camera moves.
    [/const MAX_FPS = \d+;/, 'const MAX_FPS = 1e9;'],
    [/const MOVING_FPS = \d+;/, 'const MOVING_FPS = 1e9;'],
    // The app's framing for the band, then raised and pulled back to fill the site's box as measured.
    [
      'camera.setViewOffset(width, height, 0, height * bandShift(band), width, height);',
      'camera.setViewOffset(width, height, 0, height * (globalThis.__mediaRaise ?? bandShift(band)), width, height);',
    ],
    [
      'eyeOut.copy(framed.target).addScaledVector(directionOf(yaw, orbit.pitch, way), framed.distance);',
      'eyeOut.copy(framed.target).addScaledVector(directionOf(yaw, orbit.pitch, way), framed.distance * (globalThis.__mediaMargin ?? 1));',
    ],
    // A transparent clear, so the body goes over the site's own background.
    [
      'renderer.setClearColor(smoothing ? backgroundMix : new Color(look.background));',
      'renderer.setClearColor(smoothing ? backgroundMix : new Color(look.background), globalThis.__mediaClearAlpha ?? 1);',
    ],
  ],
};

async function bundle(app) {
  const esbuild = await import('esbuild');
  // esbuild gives real paths, and macOS's temporary folder is behind a symlink: patches are matched by path.
  const appDir = await fs.realpath(app);
  const patched = new Set();
  // The page's entry lives in the temporary copy, beside the app it imports.
  const entry = path.join(appDir, 'site-media', 'entry.js');
  await fs.mkdir(path.dirname(entry), { recursive: true });
  await fs.writeFile(entry, PAGE_ENTRY);
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    tsconfigRaw: {},
    // iOS, as the iPhone build: no Android supersampling pass.
    define: { 'process.env.EXPO_OS': '"ios"' },
    logLevel: 'silent',
    plugins: [
      {
        name: 'app',
        setup(build) {
          build.onResolve({ filter: /^@\// }, (args) =>
            build.resolve(`./${args.path.slice(2)}`, { resolveDir: path.join(appDir, 'src'), kind: args.kind }),
          );
          build.onResolve({ filter: /^three$/ }, (args) =>
            args.resolveDir === TOOL ? undefined : build.resolve('three', { resolveDir: TOOL, kind: args.kind }),
          );
          build.onLoad({ filter: /\.tsx?$/ }, async (args) => {
            const file = path.relative(appDir, args.path);
            const patches = PATCHES[file];
            if (!patches) return undefined;
            let text = await fs.readFile(args.path, 'utf8');
            for (const [from, to] of patches) {
              const count = typeof from === 'string' ? text.split(from).length - 1 : (text.match(new RegExp(from, 'g')) ?? []).length;
              if (count !== 1) throw new Error(`${file}: expected one \`${from}\`, found ${count}: check render.mjs's patches`);
              text = text.replace(from, to);
            }
            patched.add(file);
            return { contents: text, loader: 'ts' };
          });
        },
      },
    ],
  });
  for (const file of Object.keys(PATCHES)) if (!patched.has(file)) throw new Error(`${file} was bundled without render.mjs's patches`);
  return result.outputFiles[0].text;
}

// ---------------------------------------------------------------------------------------------------
// The pages, the server and Chrome

const STAGE = { hero: { x: 600, y: 400 }, card: { x: 0, y: 1400 } };

/** The hero stage and the How-To card, each over its own background, in whichever accent <html> names. */
const stagePage = () => `<!doctype html>
<html data-accent="burgundy"><head><meta charset="utf-8"><link rel="stylesheet" href="/accents.css"><link rel="stylesheet" href="/hero-light.css">
<style>
html,body{margin:0;background:#000}
#hero{position:absolute;left:${STAGE.hero.x}px;top:${STAGE.hero.y}px;width:${BOARD.hero.width}px}
#card{position:absolute;left:${STAGE.card.x}px;top:${STAGE.card.y}px;width:${BOARD.howto.width}px;height:${BOARD.howto.height}px;background:${HOWTO_CARD};overflow:hidden}
#card .glow{position:absolute;left:60px;top:300px;width:600px;height:520px;border-radius:50%;background:radial-gradient(closest-side,var(--left),transparent);opacity:.3}
</style></head><body>
<div id="hero" class="hero-stage"><div class="hero-light" aria-hidden="true"></div></div>
<div id="card"><div class="glow"></div></div>
<script src="/scene.js"></script>
</body></html>`;

/**
 * The page's hero as the page builds it, for the stage-edge check: the page's own accent variables (from
 * site.css) and hero-light.css, one source (`type` mp4 or webm) or only the poster (`poster`), no filter.
 */
const seamPage = (view, type, accent, css) => {
  const source = type === 'poster' ? 'mp4' : type;
  const base = `hero-${view}-${accent}`;
  return `<!doctype html>
<html data-accent="${accent}"><head><meta charset="utf-8"><style>${css}</style><link rel="stylesheet" href="/hero-light.css">
<style>html,body{margin:0;background:#000}#hero{position:absolute;left:300px;top:240px;width:${BOARD.hero.width}px}</style>
</head><body>
<div id="hero" class="hero-stage">
  <div class="hero-light" aria-hidden="true"></div>
  <video class="rep-video" muted playsinline loop preload="${type === 'poster' ? 'none' : 'auto'}" poster="/out/${base}.webp" width="${BOARD.hero.width * SCALE}" height="${BOARD.hero.height * SCALE}"><source src="/out/${base}.${source}" type="video/${source}"></video>
</div>
</body></html>`;
};

async function serve(files, onFrame) {
  const types = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.webp': 'image/webp', '.png': 'image/png' };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    try {
      if (req.method === 'POST' && url.pathname === '/frame') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        await onFrame(url.searchParams, Buffer.concat(chunks));
        res.end('ok');
        return;
      }
      const folder = url.pathname.startsWith('/out/') ? OUT : url.pathname.startsWith('/screens/') ? SCREENS : null;
      if (folder) {
        const file = path.join(folder, path.basename(url.pathname));
        const size = (await fs.stat(file)).size;
        const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
        res.setHeader('accept-ranges', 'bytes');
        res.setHeader('content-type', types[path.extname(file)]);
        if (range) {
          const start = range[1] ? Number(range[1]) : 0;
          const end = range[2] ? Number(range[2]) : size - 1;
          res.writeHead(206, { 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
          createReadStream(file, { start, end }).pipe(res);
        } else {
          res.setHeader('content-length', size);
          createReadStream(file).pipe(res);
        }
        return;
      }
      const found = files[url.pathname];
      if (!found) {
        res.statusCode = 404;
        res.end();
        return;
      }
      const { type, body } = typeof found === 'function' ? found(url) : found;
      res.setHeader('content-type', type);
      res.setHeader('cache-control', 'no-store');
      res.end(body);
    } catch (error) {
      res.statusCode = 500;
      res.end(String(error?.stack ?? error));
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** Chrome on the stage page, with its frames handed to whichever job asked for them. */
export async function openSession({ appDir, work, names }) {
  const script = await bundle(appDir);
  const body = await fs.readFile(path.join(appDir, 'assets/body/body.bin'));
  const handlers = new Map();
  let nextJob = 1;
  const files = {
    '/info.html': { type: 'text/html', body: '<!doctype html><html><body><script src="/scene.js"></script></body></html>' },
    '/stage.html': { type: 'text/html', body: stagePage() },
    '/blank.html': { type: 'text/html', body: '<!doctype html><html><body style="margin:0;background:#000"></body></html>' },
    '/scene.js': { type: 'text/javascript', body: script },
    '/body.bin': { type: 'application/octet-stream', body },
    '/hero-light.css': { type: 'text/css', body: readFileSync(LIGHT_CSS) },
  };
  const server = await serve(files, async (params, buffer) => {
    const handler = handlers.get(params.get('job'));
    if (!handler) throw new Error(`No job ${params.get('job')}`);
    await handler(Number(params.get('i') ?? 0), buffer);
  });
  // The page drawn on the CPU, so the light and the card baked under the body are the same every time;
  // WebGL keeps the GPU.
  const chrome = await launch(path.join(work, 'chrome'), { softwareRaster: true });
  // Chrome as a visitor's draws pages, on the GPU, opened when a check needs it.
  let visitor = null;
  const viewport = { width: 1800, height: 2100, scale: SCALE };
  // The app's accents come from the bundle, and the stage's light needs them.
  await chrome.open(`${server.origin}/info.html`, viewport);
  const info = await chrome.evaluate(`media.info(${JSON.stringify(names)})`);
  files['/accents.css'] = { type: 'text/css', body: accentCss(info.accents) };
  await chrome.open(`${server.origin}/stage.html`, viewport);
  const gpu = await chrome.evaluate('media.load()');
  if (chrome.errors.length) throw new Error(`The page failed: ${JSON.stringify(chrome.errors)}`);

  return {
    chrome,
    server,
    files,
    gpu,
    info,
    work,
    /** Runs `call` in the page with a fresh job id, its frames going to `handler`. */
    async job(handler, call) {
      const id = String(nextJob++);
      handlers.set(id, handler);
      try {
        await chrome.evaluate(call(`/frame?job=${id}`));
      } finally {
        handlers.delete(id);
      }
    },
    async backToStage() {
      await chrome.open(`${server.origin}/stage.html`, viewport);
      await chrome.evaluate('media.load()');
    },
    /** A second Chrome, drawing pages on the GPU as most visitors' do: for the checks of what the page shows. */
    async visitor() {
      visitor ??= await launch(path.join(work, 'chrome-gpu'));
      return visitor;
    },
    async close() {
      await visitor?.close();
      await chrome.close();
      await server.close();
    },
  };
}

/**
 * A region of the current page at its scale, as raw RGB, once two screenshots in a row agree. Taken at once, a
 * screenshot sometimes caught a frame Chrome had not finished, a filter half applied, which moved greys by up
 * to 3 levels in a measurement. (What made the same video twice with different bytes was the GPU drawing the
 * light's gradient a level apart from one page to the next: the main Chrome draws pages on the CPU.)
 */
async function capture(chrome, clip, file) {
  let previous = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const png = await chrome.screenshot(clip);
    if (previous?.equals(png)) {
      await fs.writeFile(file, png);
      const pixels = await decode(file);
      await fs.rm(file);
      return pixels;
    }
    previous = png;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`The page never settled for a screenshot of ${JSON.stringify(clip)}`);
}

/** The hero's light or the How-To card, as the stage page draws it in `accent`, at 2x. */
async function stageBackground(session, set, accent) {
  // The stage page's requestAnimationFrame is the scene's manual clock, so wait on a timer instead.
  await session.chrome.evaluate(
    `document.documentElement.dataset.accent = ${JSON.stringify(accent)}; getComputedStyle(document.querySelector('.hero-light')).backgroundImage; new Promise((r) => setTimeout(r, 150))`,
  );
  const { width, height } = BOARD[set];
  const at = set === 'hero' ? STAGE.hero : STAGE.card;
  return capture(session.chrome, { x: at.x, y: at.y, width, height }, path.join(session.work, `${set}-${accent}-background.png`));
}

// ---------------------------------------------------------------------------------------------------
// Framing

const bandOf = (safe) => ({ top: safe.top, bottom: 1 - safe.bottom, side: Math.max(safe.left, 1 - safe.right) });

/** The box round the body over the frames `only` (all of the rep if left out), as shares of the picture. */
async function measure(session, { name, look, tints, view, aspect, band, framing, frames, only }) {
  const width = MEASURE_WIDTH;
  const height = Math.round(width / aspect);
  const box = { left: 1, top: 1, right: 0, bottom: 0 };
  await session.job(
    async (_, premultiplied) => {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (premultiplied[((height - 1 - y) * width + x) * 4 + 3] <= 2) continue;
          box.left = Math.min(box.left, x / width);
          box.right = Math.max(box.right, (x + 1) / width);
          box.top = Math.min(box.top, y / height);
          box.bottom = Math.max(box.bottom, (y + 1) / height);
        }
      }
    },
    (p) => `media.renderClip(${JSON.stringify({ name, look, tints, view, width, height, fps: FPS, frames, band, framing, only, path: p })})`,
  );
  return box;
}

const unite = (boxes) => ({
  left: Math.min(...boxes.map((b) => b.left)),
  top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
});

/**
 * The margin and raise that put `box`, measured at `from`, inside `safe` as large as it fits, in the
 * middle of it top to bottom. Pulling the camera back shrinks the picture about the point it looks at, which
 * the app's fit has put in the middle; the raise moves the picture up by a share of its height.
 */
function frameInside(box, from, safe) {
  const t = box.top + from.raise;
  const b = box.bottom + from.raise;
  const limits = [(safe.bottom - safe.top) / (b - t)];
  if (box.left < 0.5) limits.push((0.5 - safe.left) / (0.5 - box.left));
  if (box.right > 0.5) limits.push((safe.right - 0.5) / (box.right - 0.5));
  const k = Math.min(...limits);
  const raise = 0.5 + ((t + b) / 2 - 0.5) * k - (safe.top + safe.bottom) / 2;
  return { margin: from.margin / k, raise };
}

const inside = (box, safe, slack = 0.004) =>
  box.left >= safe.left - slack && box.top >= safe.top - slack && box.right <= safe.right + slack && box.bottom <= safe.bottom + slack;

const round4 = (v) => Math.round(v * 1e4) / 1e4;
const round4box = (box) => Object.fromEntries(Object.entries(box).map(([k, v]) => [k, round4(v)]));

/**
 * Frames a set of views (or one still) inside `safe`: the app's own fit for the band first, measured as
 * drawn, then brought in or out and refitted until it holds, as perspective makes pulling back not quite a
 * plain scale. The colours don't move the body, so one framing serves every accent.
 */
async function fitFraming(session, jobs, safe) {
  const band = bandOf(safe);
  const app = { raise: round4(await session.chrome.evaluate(`media.bandShift(${JSON.stringify(band)})`)), margin: 1 };
  let framing = app;
  let appBox = null;
  let boxes = [];
  for (let round = 0; round < 5; round++) {
    boxes = [];
    for (const job of jobs) boxes.push(await measure(session, { ...job, band, framing }));
    const box = unite(boxes);
    if (round === 0) appBox = round4box(box);
    if (round > 0 && inside(box, safe)) return { band, app: { ...app, box: appBox }, framing, box: round4box(box) };
    const next = frameInside(box, framing, safe);
    framing = { margin: round4(next.margin), raise: round4(next.raise) };
  }
  throw new Error(`Could not frame ${jobs[0].name} inside ${JSON.stringify(safe)}: ${JSON.stringify(unite(boxes))}`);
}

// ---------------------------------------------------------------------------------------------------
// Videos

/**
 * Renders every accent of every view of a set: one lossless intermediate at a time in Chrome, each handed
 * to the encode queue while the next is drawn.
 */
async function renderSet(session, set, accentIds, encoder, jobs, check) {
  const { info } = session;
  const clip = info.clips.find((c) => c.name === HERO_CLIP);
  const { width, height } = { width: BOARD[set].width * SCALE, height: BOARD[set].height * SCALE };
  const frames = Math.round(clip.seconds * FPS);
  if (Math.abs(frames - clip.seconds * FPS) > 1e-9) throw new Error(`${clip.seconds} s is not a whole number of frames at ${FPS} fps`);
  // Mid-rep: the far end of the movement, the bar at the chest.
  const mid = Math.round(((clip.holds?.[0] ?? 0.3) + clip.tempo[0]) * FPS);
  const done = [];
  for (const view of SITE_VIEWS) {
    if (!clip.views.some((v) => v.id === view)) throw new Error(`${clip.name} has no view ${view}`);
    const fitted = await fitFraming(
      session,
      [{ name: clip.name, look: lookOf[set](info.accents.burgundy), tints: clip.tints, view, aspect: width / height, frames }],
      SAFE[set],
    );
    for (const accent of accentIds) {
      checkDisk(session.work);
      // Draw ahead of the encoders by one video at most.
      await encoder.room(jobs + 1);
      const background = await stageBackground(session, set, accent);
      const look = lookOf[set](info.accents[accent]);
      const base = `${set}-${view}-${accent}`;
      const intermediate = path.join(session.work, `${base}.mkv`);
      const writer = lossless(intermediate, width, height);
      const kept = new Map();
      const alphas = {};
      // One frame past the end too: the first of the next rep, for the loop check.
      await session.job(
        async (i, premultiplied) => {
          if (i === 0 || i === mid || i === frames - 1 || i === frames) kept.set(i, over(premultiplied, width, height, background));
          if (set === 'hero' && (i === 0 || i === 60)) alphas[i] = alphaOf(premultiplied);
          if (i < frames) await writer.write(kept.get(i) ?? over(premultiplied, width, height, background));
        },
        (p) =>
          `media.renderClip(${JSON.stringify({ name: clip.name, look, tints: clip.tints, view, width, height, fps: FPS, frames: frames + 1, band: fitted.band, framing: fitted.framing, path: p })})`,
      );
      await writer.end();
      const first = kept.get(0);
      const loop = { lastToFirst: compare(kept.get(frames - 1), first), nextRepToFirst: compare(kept.get(frames), first) };
      if (check && set === 'hero') {
        for (const [i, alpha] of Object.entries(alphas)) await fs.writeFile(path.join(check, `hero-${view}-frame${i}.alpha`), alpha);
      }
      const midFrame = kept.get(mid);
      const task = encodeVideo({ set, view, base, intermediate, background, width, height, mid, first, midFrame, loop, check, work: session.work });
      const encoded = encoder.add(task).then((result) => ({ set, view, accent, base, fitted, frames, mid, ...result }));
      // Awaited with the rest once everything is drawn; a failure surfaces there.
      encoded.catch(() => {});
      done.push(encoded);
      console.log(`${base}: drawn; loop ${JSON.stringify(loop.nextRepToFirst)}`);
    }
  }
  return { done, frames, mid, clip };
}

function encodeVideo({ set, view, base, intermediate, background, width, height, mid, first, midFrame, loop, check, work }) {
  return async () => {
    const mp4 = path.join(OUT, `${base}.mp4`);
    const encoded = await encodeWithin(intermediate, mp4, BUDGET[set]);
    const webm = path.join(OUT, `${base}.webm`);
    const reference = await bodyReference(intermediate, background, width, height);
    const av1 = await encodeAv1(intermediate, webm, { file: mp4, bytes: encoded.bytes }, reference);
    await fs.rm(intermediate);
    const poster = path.join(OUT, `${base}.webp`);
    await webp(first, width, height, 3, poster, work);
    const decoded0 = await decodedFrame(mp4, 0);
    const posterPixels = await decode(poster);
    const checks = {
      loop,
      decodedFrame0VsSource: compare(decoded0, first),
      decodedAv1Frame0VsSource: compare(await decodedFrame(webm, 0), first),
      posterVsSource: compare(posterPixels, first),
      posterVsDecodedFrame0: compare(posterPixels, decoded0),
    };
    if (check) {
      await savePng(midFrame, width, height, 3, path.join(check, `${base}-mid-source.png`));
      await savePng(await decodedFrame(mp4, mid), width, height, 3, path.join(check, `${base}-mid-mp4.png`));
      await savePng(await decodedFrame(webm, mid), width, height, 3, path.join(check, `${base}-mid-webm.png`));
    }
    console.log(
      `${base}: mp4 ${encoded.bytes} bytes at CRF ${encoded.crf} (${encoded.tries} tries)${encoded.fits ? '' : ' OVER BUDGET'}; webm ${av1.bytes} bytes at CRF ${av1.crf} (${av1.tries} tries)`,
    );
    return {
      width,
      height,
      mp4: { bytes: encoded.bytes, crf: encoded.crf, fits: encoded.fits, codecs: avcCodecs(mp4), psnr: av1.mp4Psnr },
      webm: av1,
      poster: { bytes: (await fs.stat(poster)).size },
      checks,
      view,
    };
  };
}

// ---------------------------------------------------------------------------------------------------
// Stills

/** Seconds into the rep of a still's moment (see STRIP), on a frame. */
export function stillTime(clip, at, back = null) {
  const [holdA, holdB] = clip.holds ?? [0.3, 0.15];
  const seconds =
    back !== null
      ? holdA + clip.tempo[0] + holdB + clip.tempo[1] * back
      : at === 'start'
        ? 0
        : at === 'far'
          ? holdA + clip.tempo[0] + holdB / 2
          : holdA + clip.tempo[0] * at;
  return Math.round(seconds * FPS) / FPS;
}

/** One frame of a clip as straight RGBA, at `seconds` into the rep (rounded to a 60th). */
export async function clipStill(session, { name, look, tints, view, width, height, band, framing, seconds }) {
  const index = Math.round(seconds * FPS);
  let pixels = null;
  await session.job(
    async (_, premultiplied) => {
      pixels = straight(premultiplied, width, height);
    },
    (p) => `media.renderClip(${JSON.stringify({ name, look, tints, view, width, height, fps: FPS, frames: index + 1, band, framing, only: [index], path: p })})`,
  );
  return { pixels, index };
}

async function renderLifts(session, accentIds) {
  const { info } = session;
  const size = BOARD.lift.width * SCALE;
  const out = [];
  for (const entry of STRIP) {
    const clip = info.clips.find((c) => c.name === entry.name);
    if (clip.id !== entry.clip) throw new Error(`${entry.name} shows ${clip.id} in the app, not ${entry.clip}`);
    const view = entry.view ?? clip.views[0].id;
    if (!clip.views.some((v) => v.id === view)) throw new Error(`${clip.name} has no view ${view}`);
    const seconds = stillTime(clip, entry.at, entry.back ?? null);
    const frames = Math.round(clip.seconds * FPS);
    const fitted = await fitFraming(session, [{ name: clip.name, look: looks.howto(info.accents.burgundy), tints: clip.tints, view, aspect: 1, frames }], SAFE.still);
    const files = {};
    let index = 0;
    for (const accent of accentIds) {
      const still = await clipStill(session, {
        name: clip.name, look: looks.howto(info.accents[accent]), tints: clip.tints, view, width: size, height: size, band: fitted.band, framing: fitted.framing, seconds,
      });
      index = still.index;
      const file = path.join(OUT, `lift-${clip.slug}-${accent}.webp`);
      await webp(still.pixels, size, size, 4, file, session.work);
      files[accent] = { file, bytes: (await fs.stat(file)).size, extent: extent(still.pixels, size, size) };
    }
    out.push({ entry, clip, view, seconds: +(index / FPS).toFixed(4), fitted, files, size });
    console.log(`lift-${clip.slug}: ${view} at ${(index / FPS).toFixed(3)} s`);
  }
  return out;
}

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A file under its plain name, or the copy hash.mjs named by its content: name.<8 hex>.ext. */
function isThere(file) {
  if (existsSync(file)) return true;
  const ext = path.extname(file);
  const hashed = new RegExp(`^${escapeRe(path.basename(file, ext))}\\.[0-9a-f]{8}${escapeRe(ext)}$`);
  return existsSync(path.dirname(file)) && readdirSync(path.dirname(file)).some((name) => hashed.test(name));
}

async function renderBodyCards(session, accentIds) {
  const { info } = session;
  const clip = info.clips.find((c) => c.name === HERO_CLIP);
  const width = BODY_CARD.cssWidth * BODY_CARD.scale;
  const height = Math.round((width * BOARD.bodyCard.height) / BOARD.bodyCard.width);
  const files = {};
  for (const accent of accentIds) {
    // As BodyFigure: drawn at twice the pixels and brought down.
    let pixels = null;
    await session.job(
      async (_, premultiplied) => {
        pixels = straight(premultiplied, width * 2, height * 2, 2);
      },
      (p) => `media.renderStill(${JSON.stringify({ look: looks.gradient(info.accents[accent]), worked: clip.worked, width: width * 2, height: height * 2, path: p })})`,
    );
    const file = path.join(OUT, `body-card-${accent}.webp`);
    await webp(pixels, width, height, 4, file, session.work);
    files[accent] = { file, bytes: (await fs.stat(file)).size, extent: extent(pixels, width, height) };
  }
  return { width, height, worked: clip.worked, files };
}

async function renderOg(session) {
  const { info } = session;
  const clip = info.clips.find((c) => c.name === HERO_CLIP);
  const strip = STRIP.find((s) => s.name === HERO_CLIP);
  const seconds = stillTime(clip, strip.at);
  const look = looks.gradient(info.accents.burgundy);
  const index = Math.round(seconds * FPS);
  const fitted = await fitFraming(session, [{ name: clip.name, look, tints: clip.tints, view: 'q', aspect: 1, frames: index + 1, only: [index] }], SAFE.og);
  const { pixels } = await clipStill(session, {
    name: clip.name, look, tints: clip.tints, view: 'q', width: OG_SIZE, height: OG_SIZE, band: fitted.band, framing: fitted.framing, seconds,
  });
  await webp(pixels, OG_SIZE, OG_SIZE, 4, OG_BODY, session.work);
  return { width: OG_SIZE, height: OG_SIZE, bytes: (await fs.stat(OG_BODY)).size, seconds: +(index / FPS).toFixed(4), extent: extent(pixels, OG_SIZE, OG_SIZE), framing: fitted };
}

// ---------------------------------------------------------------------------------------------------
// The stills' colour matrices

/** The screens and cards the matrices apply to, one file per name (a plain name wins over its hashed copy). */
function stillImages() {
  const byStem = new Map();
  for (const f of readdirSync(SCREENS).filter((f) => /\.(webp|png)$/.test(f)).sort()) {
    const stem = f.replace(/(\.[0-9a-f]{8})?\.(webp|png)$/, '');
    const plain = !/\.[0-9a-f]{8}\.(webp|png)$/.test(f);
    if (!byStem.has(stem) || plain) byStem.set(stem, f);
  }
  return [...byStem.entries()].map(([stem, file]) => ({ stem, file }));
}

/** The accent's colours the screens draw with, by role. */
const roles = (a) => ({ dark: a.dark, light: a.light, left: a.gradient.left, right: a.gradient.right, low: a.gradient.low, base: a.gradient.base });
const BACKDROPS = { '#000000': 'black', '#1C1C1E': 'surface', '#2C2C2E': 'inset', '#111113': 'card', '#0B0B0D': 'stage', '#FFFFFF': 'white' };

/**
 * The colours the matrices must carry over: the accent's own six from accents.ts, and every tint the
 * screens draw, found by sampling them. Each sampled colour is explained as one of the six at some alpha
 * over one of the backdrops, and carried to the same mix of the other accent's colour; a colour no mix
 * explains within 1.5 is left out and reported.
 */
async function samplePairs(images, burgundy) {
  const counts = new Map();
  for (const { file } of images) {
    const pixels = await decode(path.join(SCREENS, file));
    for (let i = 0; i < pixels.length; i += 3) {
      const key = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const colours = [...counts.entries()]
    .map(([key, n]) => ({ rgb: [(key >> 16) / 255, ((key >> 8) & 255) / 255, (key & 255) / 255], n }))
    .filter((c) => chroma(c.rgb) >= 3)
    .sort((a, b) => b.n - a.n || a.rgb[0] - b.rgb[0] || a.rgb[1] - b.rgb[1] || a.rgb[2] - b.rgb[2]);
  // The most common colours, each at least 1.5 from those already taken.
  const taken = [];
  for (const c of colours) {
    if (taken.length >= 48) break;
    if (taken.some((t) => deltaE(t.rgb, c.rgb) < 1.5)) continue;
    taken.push(c);
  }
  const source = roles(burgundy);
  const explained = [];
  const unexplained = [];
  for (const c of taken) {
    // One of the six itself, as near as the image's compression leaves it.
    let best = null;
    for (const [role, hex] of Object.entries(source)) {
      const error = deltaE(hexToRgb(hex), c.rgb);
      if (error <= 1.2 && (!best || error < best.error)) best = { role, backdrop: null, alpha: 1, error };
    }
    if (best) {
      explained.push({ colour: rgbToHex(c.rgb), pixels: c.n, ...best, error: +best.error.toFixed(2) });
      continue;
    }
    for (const [role, hex] of Object.entries(source)) {
      for (const backdrop of Object.keys(BACKDROPS)) {
        const a = hexToRgb(hex);
        const bg = hexToRgb(backdrop);
        let num = 0;
        let den = 0;
        for (let i = 0; i < 3; i++) {
          num += (c.rgb[i] - bg[i]) * (a[i] - bg[i]);
          den += (a[i] - bg[i]) ** 2;
        }
        const alpha = Math.round(Math.min(1, Math.max(0, num / den)) * 100) / 100;
        const error = deltaE(overColour(a, alpha, bg), c.rgb);
        if (!best || error < best.error) best = { role, backdrop, alpha, error };
      }
    }
    const entry = { colour: rgbToHex(c.rgb), pixels: c.n, ...best, error: +best.error.toFixed(2) };
    (best.error <= 1.5 ? explained : unexplained).push(entry);
  }
  return { explained, unexplained };
}

/** Each pair burgundy to `to`, the six weighted most, the sampled tints by how much of the screens they cover. */
function pairsFor(burgundy, to, explained) {
  const [from, target] = [roles(burgundy), roles(to)];
  const pairs = Object.keys(from).map((role) => ({ name: role, from: hexToRgb(from[role]), to: hexToRgb(target[role]), weight: 4 }));
  const total = explained.reduce((s, e) => s + Math.sqrt(e.pixels), 0);
  for (const e of explained) {
    if (e.alpha >= 0.98) continue; // the colour itself, already one of the six
    const bg = hexToRgb(e.backdrop);
    pairs.push({
      name: `${e.role} at ${e.alpha} over ${BACKDROPS[e.backdrop]} (${e.colour})`,
      from: overColour(hexToRgb(from[e.role]), e.alpha, bg),
      to: overColour(hexToRgb(target[e.role]), e.alpha, bg),
      weight: (8 * Math.sqrt(e.pixels)) / total,
    });
  }
  return pairs;
}

/** What the page must do with the inline <svg>: keep it out of the flow, or its line box moves what follows. */
const FILTERS_SVG_CSS = '.still-filters { position: absolute; width: 0; height: 0; overflow: hidden; }';

/** An inline <svg> holding one filter per accent, ready to paste into a page. */
const filtersSvg = (filters, space) =>
  `<svg class="still-filters" width="0" height="0" aria-hidden="true" focusable="false">${Object.entries(filters)
    .map(([accent, { d }]) => svgFilter(`still-${accent}`, d, space))
    .join('')}</svg>\n`;

/** Paints swatches through each accent's filter in `chrome` and reads them back: [accent][i] → [r, g, b]. */
async function swatchesThrough(session, chrome, svg, accents, colours) {
  const size = 8;
  const columns = 40;
  const rows = Math.ceil(colours.length / columns);
  const html = colours.map((c, i) => `<i style="left:${(i % columns) * size}px;top:${Math.floor(i / columns) * size}px;background:${rgbToHex(c)}"></i>`).join('');
  const out = {};
  for (const accent of accents) {
    await chrome.open(`${session.server.origin}/blank.html`, { width: columns * size, height: rows * size, scale: 1 });
    await chrome.evaluate(
      `document.body.innerHTML = ${JSON.stringify(`<style>${FILTERS_SVG_CSS} i{position:absolute;width:${size}px;height:${size}px}body{filter:${accent ? `url(#still-${accent})` : 'none'}}</style>${svg}${html}`)}; new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
    const pixels = await capture(chrome, { x: 0, y: 0, width: columns * size, height: rows * size }, path.join(session.work, 'swatches.png'));
    const width = columns * size;
    out[accent ?? 'none'] = colours.map((_, i) => {
      const at = ((Math.floor(i / columns) * size + size / 2) * width + (i % columns) * size + size / 2) * 3;
      return [pixels[at] / 255, pixels[at + 1] / 255, pixels[at + 2] / 255];
    });
  }
  return out;
}

/** One still drawn at its own size in `chrome`, through `accent`'s filter (or none), read back as RGB. */
async function imageThrough(session, chrome, svg, image, accent, width, height) {
  await chrome.open(`${session.server.origin}/blank.html`, { width, height, scale: 1 });
  await chrome.evaluate(
    `document.body.innerHTML = ${JSON.stringify(`<style>${FILTERS_SVG_CSS}</style>${svg}<img src="/screens/${image}" width="${width}" height="${height}" style="display:block;filter:${accent ? `url(#still-${accent})` : 'none'}">`)}; document.querySelector('img').decode().then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))`,
  );
  return capture(chrome, { x: 0, y: 0, width, height }, path.join(session.work, 'image.png'));
}

/** OKLab of 8-bit colours, kept: the screens hold far fewer colours than pixels. */
const labs = new Map();
const labOf = (r, g, b) => {
  const key = (r << 16) | (g << 8) | b;
  let lab = labs.get(key);
  if (!lab) {
    lab = oklab([r / 255, g / 255, b / 255]);
    labs.set(key, lab);
  }
  return lab;
};
const labDistance = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Distances counted in hundredths, for their mean, percentiles and largest without keeping them all. */
function distances() {
  const bins = new Uint32Array(5001);
  let count = 0;
  let sum = 0;
  let max = 0;
  return {
    add(v) {
      bins[Math.min(5000, Math.round(v * 100))]++;
      count++;
      sum += v;
      if (v > max) max = v;
    },
    get count() {
      return count;
    },
    get mean() {
      return count ? sum / count : 0;
    },
    get max() {
      return max;
    },
    percentile(p) {
      let seen = 0;
      for (let i = 0; i < bins.length; i++) {
        seen += bins[i];
        if (seen >= p * count) return i / 100;
      }
      return 0;
    },
  };
}

/**
 * Fits each accent's matrix in both colour spaces, measures both in Chrome on swatches and on the real
 * screens, and keeps the space that measures better. Grey shift is how far Chrome moves a grey pixel of a
 * screen (R and G within 2, blue up to 8 above), the accent error how far it lands from the accent's own
 * colour: on the fitted pairs' swatches, and on every screen pixel within 1 of a pair's burgundy colour.
 */
async function fitStillFilters(session, accentIds, check) {
  const { accents } = session.info;
  const images = stillImages();
  const sampled = await samplePairs(images, accents.burgundy);
  const others = accentIds.filter((a) => a !== 'burgundy');
  const sizes = {};
  for (const { file } of images) {
    const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(SCREENS, file)], { encoding: 'utf8' })
      .trim()
      .split(',')
      .map(Number);
    sizes[file] = { width: w, height: h };
  }
  const candidates = {};
  for (const space of SPACES) {
    const filters = {};
    for (const accent of others) {
      const pairs = pairsFor(accents.burgundy, accents[accent], sampled.explained);
      filters[accent] = { ...fitMatrix(pairs, space), pairs };
    }
    const svg = filtersSvg(filters, space);
    // Swatches: the pairs and the greys.
    const report = {};
    for (const accent of others) {
      const { pairs } = filters[accent];
      const colours = [...pairs.map((p) => p.from), ...GREYS.map(hexToRgb)];
      const read = (await swatchesThrough(session, session.chrome, svg, [accent], colours))[accent];
      const pairErrors = pairs.map((p, i) => ({
        name: p.name,
        from: rgbToHex(p.from),
        target: rgbToHex(p.to),
        model: rgbToHex(applyMatrix(filters[accent].d, p.from, space)),
        chrome: rgbToHex(read[i]),
        error: +deltaE(read[i], p.to).toFixed(2),
        chromeVsModel: +deltaE(read[i], applyMatrix(filters[accent].d, p.from, space)).toFixed(2),
      }));
      const greyShift = GREYS.map((g, i) => ({ grey: g, chrome: rgbToHex(read[pairs.length + i]), shift: +deltaE(read[pairs.length + i], hexToRgb(g)).toFixed(2) }));
      report[accent] = { pairs: pairErrors, greys: greyShift };
    }
    // The real screens and cards. Which pair a screen colour is (within 1 of its burgundy colour) is the
    // same for every accent: the pairs' burgundy colours are.
    for (const accent of others) report[accent].images = {};
    const fromLabs = filters[others[0]].pairs.map((p) => oklab(p.from));
    const pairOf = new Map();
    const pairIndex = (r, g, b) => {
      const key = (r << 16) | (g << 8) | b;
      if (!pairOf.has(key)) {
        const lab = labOf(r, g, b);
        let best = -1;
        let bestDistance = 1;
        fromLabs.forEach((from, k) => {
          const e = labDistance(lab, from);
          if (e < bestDistance) [best, bestDistance] = [k, e];
        });
        pairOf.set(key, best);
      }
      return pairOf.get(key);
    };
    for (const { file, stem } of images) {
      const { width, height } = sizes[file];
      const plain = await imageThrough(session, session.chrome, svg, file, null, width, height);
      if (check && space === 'sRGB') await savePng(plain, width, height, 3, path.join(check, `still-${stem}-burgundy.png`));
      for (const accent of others) {
        const through = await imageThrough(session, session.chrome, svg, file, accent, width, height);
        const toLabs = filters[accent].pairs.map((p) => oklab(p.to));
        const greyShift = distances();
        const nearGreyShift = distances();
        let nearGreyLevels = 0;
        const accentError = distances();
        for (let i = 0; i < plain.length; i += 3) {
          const [r, g, b] = [plain[i], plain[i + 1], plain[i + 2]];
          const after = labOf(through[i], through[i + 1], through[i + 2]);
          const blue = b - (r + g) / 2;
          if (Math.abs(r - g) <= 2 && blue >= -2 && blue <= 8) {
            // A grey (red equal to green, as every grey the app draws), or within 2 levels of one: what the
            // image's compression leaves of a grey, or the faintest trace of the accent.
            const shift = labDistance(labOf(r, g, b), after);
            if (r === g) greyShift.add(shift);
            else {
              nearGreyShift.add(shift);
              for (let c = 0; c < 3; c++) nearGreyLevels = Math.max(nearGreyLevels, Math.abs(through[i + c] - plain[i + c]));
            }
            continue;
          }
          const k = pairIndex(r, g, b);
          if (k >= 0) accentError.add(labDistance(after, toLabs[k]));
        }
        report[accent].images[stem] = {
          greyPixels: greyShift.count,
          greyShiftMax: +greyShift.max.toFixed(2),
          greyShiftP999: greyShift.percentile(0.999),
          nearGreyPixels: nearGreyShift.count,
          nearGreyShiftMax: +nearGreyShift.max.toFixed(2),
          nearGreyShiftP999: nearGreyShift.percentile(0.999),
          nearGreyShiftMean: +nearGreyShift.mean.toFixed(3),
          nearGreyLevelsMax: nearGreyLevels,
          accentPixels: accentError.count,
          accentErrorMean: +accentError.mean.toFixed(2),
          accentErrorP99: accentError.percentile(0.99),
        };
        if (check && (space === 'sRGB' || ['amber', 'ocean', 'plum'].includes(accent))) {
          await savePng(through, width, height, 3, path.join(check, `still-${space}-${stem}-${accent}.png`));
        }
      }
    }
    for (const accent of others) {
      const r = report[accent];
      const fitted = r.pairs;
      const imageValues = Object.values(r.images);
      r.summary = {
        pairErrorMean: +(fitted.reduce((s, p) => s + p.error, 0) / fitted.length).toFixed(2),
        pairErrorMax: Math.max(...fitted.map((p) => p.error)),
        coreErrorMax: Math.max(...fitted.slice(0, 6).map((p) => p.error)),
        greySwatchShiftMax: Math.max(...r.greys.map((g) => g.shift)),
        imageGreyShiftMax: Math.max(...imageValues.map((v) => v.greyShiftMax)),
        imageNearGreyShiftMax: Math.max(...imageValues.map((v) => v.nearGreyShiftMax)),
        imageNearGreyShiftP999: Math.max(...imageValues.map((v) => v.nearGreyShiftP999)),
        imageNearGreyLevelsMax: Math.max(...imageValues.map((v) => v.nearGreyLevelsMax)),
        imageAccentErrorMean: +(
          imageValues.reduce((s, v) => s + v.accentErrorMean * v.accentPixels, 0) / Math.max(1, imageValues.reduce((s, v) => s + v.accentPixels, 0))
        ).toFixed(2),
        imageAccentErrorP99: Math.max(...imageValues.map((v) => v.accentErrorP99)),
        chromeVsModelMax: Math.max(...fitted.map((p) => p.chromeVsModel)),
      };
    }
    candidates[space] = { filters, svg, report };
    console.log(`stills in ${space}: ${JSON.stringify(Object.fromEntries(others.map((a) => [a, report[a].summary])))}`);
  }
  // Of the spaces that keep every grey (no grey pixel of a screen, and no grey swatch, moved by a level), the
  // one whose worst accent lands nearest its colours on the screens; sRGB, first, on a tie.
  const keepsGreys = (space) => others.every((a) => candidates[space].report[a].summary.imageGreyShiftMax < 1 && candidates[space].report[a].summary.greySwatchShiftMax < 1);
  const score = (space) => Math.max(...others.map((a) => candidates[space].report[a].summary.imageAccentErrorMean));
  const kept = SPACES.filter(keepsGreys);
  if (!kept.length) throw new Error('Neither colour space kept the greys: see the stills report');
  const space = kept.reduce((best, s) => (score(s) < score(best) ? s : best));
  // The kept space's swatches again in a Chrome drawing on the GPU, as most visitors' do.
  const visitor = await session.visitor();
  const onGpu = {};
  for (const accent of others) {
    const { pairs, d } = candidates[space].filters[accent];
    const colours = [...pairs.map((p) => p.from), ...GREYS.map(hexToRgb)];
    const read = (await swatchesThrough(session, visitor, candidates[space].svg, [accent], colours))[accent];
    onGpu[accent] = {
      pairErrorMax: +Math.max(...pairs.map((p, i) => deltaE(read[i], p.to))).toFixed(2),
      coreErrorMax: +Math.max(...pairs.slice(0, 6).map((p, i) => deltaE(read[i], p.to))).toFixed(2),
      greySwatchShiftMax: +Math.max(...GREYS.map((g, i) => deltaE(read[pairs.length + i], hexToRgb(g)))).toFixed(2),
      chromeVsModelMax: +Math.max(...pairs.map((p, i) => deltaE(read[i], applyMatrix(d, p.from, space)))).toFixed(2),
    };
  }
  return {
    space,
    candidates,
    sampled,
    onGpu,
    images: images.map((i) => i.file),
    keepsGreys: Object.fromEntries(SPACES.map((s) => [s, keepsGreys(s)])),
    score: Object.fromEntries(SPACES.map((s) => [s, +score(s).toFixed(2)])),
  };
}

// ---------------------------------------------------------------------------------------------------
// The hero's stage edge, as the page will show it

/** The body's pixels, top row first, grown by `radius` pixels: everything near enough for a codec's ringing. */
function nearBody(alpha, side, radius) {
  let mask = new Uint8Array(side * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) mask[y * side + x] = alpha[(side - 1 - y) * side + x] > 0 ? 1 : 0;
  for (const across of [true, false]) {
    const out = new Uint8Array(side * side);
    for (let a = 0; a < side; a++) {
      for (let b = 0; b < side; b++) {
        for (let k = Math.max(0, b - radius); k <= Math.min(side - 1, b + radius); k++) {
          if (across ? mask[a * side + k] : mask[k * side + a]) {
            out[across ? a * side + b : b * side + a] = 1;
            break;
          }
        }
      }
    }
    mask = out;
  }
  return mask;
}

/** Mean, 99th percentile and largest of absolute differences, and the mean signed difference per channel. */
function zoneStats() {
  const histogram = new Array(256).fill(0);
  const signed = [0, 0, 0];
  let count = 0;
  return {
    add(c, d) {
      histogram[Math.abs(d)]++;
      signed[c] += d;
      if (c === 0) count++;
    },
    result() {
      const total = count * 3;
      if (!total) return null;
      let seen = 0;
      let p99 = 0;
      let max = 0;
      let sum = 0;
      for (let d = 0; d < 256; d++) {
        if (histogram[d]) max = d;
        sum += d * histogram[d];
        if (seen < total * 0.99) {
          seen += histogram[d];
          p99 = d;
        }
      }
      return { pixels: count, mean: +(sum / total).toFixed(3), p99, max, signed: signed.map((v) => +(v / count).toFixed(3)) };
    },
  };
}

/**
 * The hero as the page shows it, one accent, view and source at a time, at 1x and 2x: how far the stage's
 * pixels with the video differ from the CSS light alone, away from the body (12 video pixels clear of it).
 * `feather` is the video's outer 7%, where its mask fades it into the light; `edge` the band from 7% to 12%
 * inside, where the video is opaque, so any difference between its light and the CSS light shows in full.
 */
async function seamCheck(session, view, type, accent, css, check) {
  const results = {};
  const alphaFile = path.join(check, `hero-${view}-frame${type === 'poster' ? 0 : 60}.alpha`);
  if (!existsSync(alphaFile)) throw new Error(`No ${alphaFile}: render the hero with --check first`);
  const side = BOARD.hero.width * SCALE;
  const near = nearBody(await fs.readFile(alphaFile), side, 12);
  const label = `seam-${view}-${type}-${accent}`;
  session.files['/seam.html'] = { type: 'text/html', body: seamPage(view, type, accent, css) };
  for (const scale of [1, 2]) {
    const margin = 60;
    const clip = { x: 300 - margin, y: 240 - margin, width: BOARD.hero.width + margin * 2, height: BOARD.hero.height + margin * 2 };
    const chrome = await session.visitor();
    await chrome.open(`${session.server.origin}/seam.html`, { width: 1200, height: 1000, scale });
    await chrome.evaluate(
      type === 'poster'
        ? `(async () => {
      const image = new Image();
      image.src = document.querySelector('video').poster;
      await image.decode();
      await new Promise((r) => setTimeout(r, 300));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`
        : `(async () => {
      const v = document.querySelector('video');
      if (v.readyState < 2) await new Promise((r) => v.addEventListener('loadeddata', r, { once: true }));
      v.currentTime = 1;
      await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`,
    );
    const withVideo = await capture(chrome, clip, path.join(session.work, `${label}-${scale}x.png`));
    await chrome.evaluate(`document.querySelector('video').style.visibility = 'hidden'; new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const lightOnly = await capture(chrome, clip, path.join(session.work, `${label}-${scale}x-light-only.png`));
    const w = clip.width * scale;
    const h = clip.height * scale;
    const m = margin * scale;
    const s = BOARD.hero.width * scale;
    const feather = Math.round(s * 0.07);
    const edge = Math.round(s * 0.12);
    const zones = { feather: zoneStats(), edge: zoneStats() };
    const diff = Buffer.alloc(w * h * 3);
    for (let sy = 0; sy < s; sy++) {
      for (let sx = 0; sx < s; sx++) {
        const inset = Math.min(sx, sy, s - 1 - sx, s - 1 - sy);
        if (inset >= edge) continue;
        if (near[Math.floor((sy * side) / s) * side + Math.floor((sx * side) / s)]) continue;
        const zone = inset < feather ? zones.feather : zones.edge;
        const at = ((sy + m) * w + sx + m) * 3;
        for (let c = 0; c < 3; c++) {
          const d = withVideo[at + c] - lightOnly[at + c];
          diff[at + c] = Math.min(255, Math.abs(d) * 16);
          zone.add(c, d);
        }
      }
    }
    if (scale === 2 || ['burgundy', 'amber', 'ocean', 'plum'].includes(accent)) {
      await savePng(withVideo, w, h, 3, path.join(check, `${label}-${scale}x.png`));
      await savePng(diff, w, h, 3, path.join(check, `${label}-${scale}x-difference-x16.png`));
    }
    results[`${scale}x`] = { feather: zones.feather.result(), edge: zones.edge.result() };
  }
  return results;
}

// ---------------------------------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const wants = (part) => args.only.has(part);
  await fs.mkdir(OUT, { recursive: true });
  checkDisk(OUT);
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'wellstead-media-'));
  if (args.check) await fs.mkdir(args.check, { recursive: true });
  let session = null;
  try {
    const app = await appSource(args, work);
    const { three } = checkApp(app.dir);
    session = await openSession({ appDir: app.dir, work, names: [...new Set([HERO_CLIP, ...STRIP.map((s) => s.name)])] });
    const { info } = session;
    const allAccents = Object.keys(info.accents);
    for (const a of args.accents ?? []) if (!allAccents.includes(a)) throw new Error(`The app has no accent ${a}: ${allAccents.join(', ')}`);
    // The app's order, whatever order they were asked for in.
    const accentIds = allAccents.filter((a) => !args.accents || args.accents.includes(a));
    const chromeVersion = execFileSync(CHROME, ['--version'], { encoding: 'utf8' }).trim();
    console.log(`Rendering ${app.rev} with three ${three} on ${session.gpu.renderer}, ${session.gpu.samples}x MSAA, in ${accentIds.join(', ')}`);
    const previous = existsSync(MEDIA_JSON) ? JSON.parse(readFileSync(MEDIA_JSON, 'utf8')) : {};
    // A media.json from before the accents were drawn says nothing that still holds.
    const old = !previous.heroLight;
    const rel = (file) => path.relative(PUBLIC, file).split(path.sep).join('/');
    const heroClip = info.clips.find((c) => c.name === HERO_CLIP);
    const media = {
      about:
        "What site-tools/media/render.mjs made from the app's own scene code: every 3D picture on the site, drawn exactly in each accent, so no filter touches them. Plain names; site-tools/hash.mjs names the files by content.",
      rerun: {
        how: 'cd server/site-tools/media && npm ci && node render.mjs, then from server/: node site-tools/hash.mjs',
        options:
          '--rev <commit> (default 387dcf8, build 7) | --app <checkout>; --accents burgundy,ember,… (default all); --only hero,howto,lifts,card,og,filters (default all); --check <dir> (check images and the hero stage-edge check); --jobs <n> (encodes side by side, default 3)',
        time: 'about 28 minutes for everything with --check on an M2 Pro (27 min 30 s on 2026-12-22), most of it drawing and encoding the 48 videos',
        deterministic:
          "The same inputs, hero-light.css included, make the same bytes on the same machine and Chrome: the body comes from WebGL on its GPU, the light and card under it are drawn on the CPU, as Chrome drew the same CSS gradient a level apart from one page to the next on the GPU.",
      },
      made: { by: 'server/site-tools/media/render.mjs', rev: app.rev, three, renderer: session.gpu.renderer, msaa: session.gpu.samples, chrome: chromeVersion },
      accents: info.accents,
      views: {
        hero: SITE_VIEWS.map((id) => ({ id, label: heroClip.views.find((v) => v.id === id).label })),
        howto: SITE_VIEWS.map((id) => ({ id, label: heroClip.views.find((v) => v.id === id).label })),
      },
      names: {
        video: 'site/media/<set>-<view>-<accent>.<ext>: set hero or howto, view q, side or top, ext webm (AV1), mp4 (H.264) or webp (the poster, frame 0)',
        lift: 'site/media/lift-<slug>-<accent>.webp',
        bodyCard: 'site/media/body-card-<accent>.webp',
      },
      heroLight: {
        file: 'server/site-tools/hero-light.css',
        selectors: ['.hero-stage', '.hero-light', '.hero-stage .rep-video'],
        customProperties: {
          '--left': 'accents.ts gradient.left: the wide glow, 0.45 at its middle',
          '--right': 'accents.ts gradient.right: the middle glow, 0.32',
          '--low': 'accents.ts gradient.low: the small bright core, 0.07',
        },
        contract:
          "hero-light.css reads --left, --right and --low from the element's accent (site.css sets them per data-accent on <html>), so one block serves every accent. render.mjs draws that same file, with each accent's values from accents.ts, under the body of hero-<view>-<accent>.*, so the video's own pixels are the light and its feathered edge meets the CSS light. The page must show hero-<view>-<accent> for the accent on <html> and put no filter on .hero-stage. The light reaches 75% past the stage sideways and 46% up and down, so the hero clips its overflow.",
      },
      stages: old ? {} : (previous.stages ?? {}),
      looks: {
        gradient: "useGradientBodyLook: clay dim(gradient.left, 0.42), muscles #EDEDED, lift 0.5 (hero videos, body card, og-body)",
        howto: "useBodyLook, dark: clay #44444A, muscles the accent's dark, lift 0.5 (How-To videos, lift stills)",
        byAccent: Object.fromEntries(allAccents.map((a) => [a, { gradient: looks.gradient(info.accents[a]), howto: looks.howto(info.accents[a]) }])),
      },
      files: old ? {} : (previous.files ?? {}),
      lifts: old ? [] : (previous.lifts ?? []),
      checks: old ? {} : (previous.checks ?? {}),
    };

    const encoder = queue(args.jobs);
    const encodes = [];
    const sets = {};
    for (const set of ['hero', 'howto']) {
      if (!wants(set)) continue;
      const result = await renderSet(session, set, accentIds, encoder, args.jobs, args.check);
      sets[set] = result;
      encodes.push(...result.done);
    }

    if (wants('lifts')) {
      const lifts = await renderLifts(session, accentIds);
      media.stages.lift = { board: BOARD.lift, aspect: '1 / 1', image: { width: BOARD.lift.width * SCALE, height: BOARD.lift.height * SCALE }, look: 'howto', safe: SAFE.still, background: 'transparent' };
      media.lifts = lifts.map(({ entry, clip, view, seconds, fitted, files, size }) => {
        for (const [accent, f] of Object.entries(files)) {
          media.files[rel(f.file)] = { width: size, height: size, bytes: f.bytes, accent, look: 'howto', view, seconds, transparent: true, bodyBox: f.extent };
        }
        return {
          slug: clip.slug,
          name: clip.name,
          lines: clip.lines,
          clip: clip.id,
          view,
          viewLabel: clip.views.find((v) => v.id === view).label,
          moment: entry.back !== undefined ? { back: entry.back } : { at: entry.at },
          seconds,
          rep: +clip.seconds.toFixed(3),
          worked: clip.worked,
          framing: fitted,
          files: Object.fromEntries(accentIds.map((a) => [a, `site/media/lift-${clip.slug}-${a}.webp`])),
        };
      });
    }

    if (wants('card')) {
      const card = await renderBodyCards(session, accentIds);
      media.stages.bodyCard = {
        board: BOARD.bodyCard,
        aspect: `${card.width} / ${card.height}`,
        image: { width: card.width, height: card.height },
        look: 'gradient',
        worked: card.worked,
        background: 'transparent',
        from: `createBodyStills, as the Up Next card's BodyFigure: ${HERO_CLIP}'s muscles, facing them, drawn at 2x and brought down`,
        shown: `${BODY_CARD.cssWidth} CSS px wide at most (site.css .unc-body on a phone), so drawn for a ${BODY_CARD.scale}x screen`,
      };
      for (const [accent, f] of Object.entries(card.files)) {
        media.files[rel(f.file)] = { width: card.width, height: card.height, bytes: f.bytes, accent, view: 'front', look: 'gradient', transparent: true, bodyBox: f.extent };
      }
    }

    if (wants('og')) {
      const og = await renderOg(session);
      media.files[rel(OG_BODY)] = {
        width: og.width, height: og.height, bytes: og.bytes, accent: 'burgundy', view: 'q', look: 'gradient', seconds: og.seconds, transparent: true, framing: og.framing, bodyBox: og.extent,
      };
    }

    // Everything drawn: wait for the encoders.
    const videos = await Promise.all(encodes);
    for (const set of Object.keys(sets)) {
      const { width, height } = BOARD[set];
      media.stages[set] = {
        board: BOARD[set],
        aspect: `${width} / ${height}`,
        video: { width: width * SCALE, height: height * SCALE },
        fps: FPS,
        frames: sets[set].frames,
        duration: +(sets[set].frames / FPS).toFixed(4),
        look: set === 'hero' ? 'gradient' : 'howto',
        clip: HERO_CLIP,
        safe: SAFE[set],
        background:
          set === 'hero'
            ? "site-tools/hero-light.css in the accent, drawn by Chrome under the body: the video is opaque and holds the light"
            : `${HOWTO_CARD} with the board's stage glow in the accent (radial-gradient(closest-side, var(--left), transparent) at 0.3, 600 × 520 at 60, 300 of the 720 × 626 card): the video is opaque and covers the card`,
        framing: Object.fromEntries(videos.filter((v) => v.set === set && v.accent === accentIds[0]).map((v) => [v.view, v.fitted])),
      };
    }
    for (const v of videos) {
      const common = { width: v.width, height: v.height, set: v.set, view: v.view, accent: v.accent, look: media.stages[v.set].look };
      const timing = { fps: FPS, frames: v.frames, duration: +(v.frames / FPS).toFixed(4) };
      media.files[`site/media/${v.base}.mp4`] = {
        ...common, ...timing, bytes: v.mp4.bytes, codecs: v.mp4.codecs, crf: v.mp4.crf, withinBudget: v.mp4.fits, budget: BUDGET[v.set], lumaPsnr: v.mp4.psnr, codec: `H.264 High, ${CODEC_NOTE}`,
      };
      media.files[`site/media/${v.base}.webm`] = {
        ...common, ...timing, bytes: v.webm.bytes, codecs: v.webm.codecs, crf: v.webm.crf, saving: v.webm.saving, lumaPsnr: v.webm.psnr, codec: `AV1 Main, ${CODEC_NOTE}`,
      };
      media.files[`site/media/${v.base}.webp`] = { ...common, bytes: v.poster.bytes, frame: 0 };
      media.checks[v.base] = v.checks;
    }

    if (wants('filters')) {
      const fitted = await fitStillFilters(session, accentIds, args.check);
      const chosen = fitted.candidates[fitted.space];
      const others = Object.keys(chosen.filters);
      await fs.writeFile(FILTERS_SVG, chosen.svg);
      const file = {
        about:
          "SVG colour matrices that turn the site's burgundy stills (the phone screens and share cards in public/site/screens) to each accent, written as still-filters.svg: one <filter id=\"still-<accent>\"> per accent but burgundy, applied with filter: url(#still-<accent>). Each is the identity on every colour with red equal to green, which every grey the app draws is (black, white, neutral greys, iOS's cool greys, #44444A, #A1A1A6), and moves the rest along red minus green to fit the accent: R' = R + d0 (R - G) / 2, G' = G + d1 (R - G) / 2, B' = B + d2 (R - G) / 2. Fitted by OKLab distance on the accent's six colours from accents.ts and the tints sampled from the screens, in both colour spaces, then measured in Chrome on swatches and on the real images. Errors are OKLab distance x 100. Nothing touches the 3D media: it is drawn in every accent.",
        colorInterpolationFilters: fitted.space,
        chosenBecause: `measured in Chrome (drawing on the CPU, so the same every run) on the 13 screens and cards: both spaces keep every grey (${JSON.stringify(fitted.keepsGreys)}), and the worst accent's mean error on the screens' accent pixels is ${JSON.stringify(fitted.score)}, lower is better`,
        measuredIn: 'Chrome with --disable-gpu-rasterization, whose screenshots are the same every run; onGpu repeats the swatches of the space kept in Chrome drawing on the GPU, as most visitors do',
        pageCss: FILTERS_SVG_CSS,
        burgundy: 'none',
        ...Object.fromEntries(
          others.map((a) => [a, { d: chosen.filters[a].d, values: matrixValues(chosen.filters[a].d).map((row) => row.join(' ')).join('  '), summary: chosen.report[a].summary, onGpu: fitted.onGpu[a] }]),
        ),
        sampled: { images: fitted.images, tints: fitted.sampled.explained, leftOut: fitted.sampled.unexplained },
        // In full for the space kept: each pair as fitted and as Chrome drew it, each grey, each image. The
        // other space by its summary.
        measured: Object.fromEntries(
          SPACES.map((space) => {
            const { filters, report } = fitted.candidates[space];
            const byAccent = (a) =>
              space === fitted.space
                ? {
                    d: filters[a].d,
                    summary: report[a].summary,
                    pairs: report[a].pairs.map(({ name, from, target, chrome, error }) => ({ name, from, target, chrome, error })),
                    greys: Object.fromEntries(report[a].greys.map(({ grey, shift }) => [grey, shift])),
                    images: report[a].images,
                  }
                : { d: filters[a].d, summary: report[a].summary };
            return [space, Object.fromEntries(others.map((a) => [a, byAccent(a)]))];
          }),
        ),
      };
      await fs.writeFile(FILTERS_JSON, `${JSON.stringify(file, null, 2)}\n`);
      await session.backToStage();
    }

    if (args.check && wants('hero')) {
      const site = siteAccents();
      // The page's own accent values must be the app's.
      const mismatches = [];
      for (const a of accentIds) {
        const ours = { '--accent': info.accents[a].dark, '--base': info.accents[a].gradient.base, '--left': info.accents[a].gradient.left, '--right': info.accents[a].gradient.right, '--low': info.accents[a].gradient.low, '--fill': info.accents[a].light };
        for (const [name, value] of Object.entries(ours)) {
          if ((site.values[a]?.[name] ?? '').toUpperCase() !== value.toUpperCase()) mismatches.push(`${a} ${name}: site.css ${site.values[a]?.[name]}, app ${value}`);
        }
      }
      media.checks.siteCssAccents = { file: site.file, matchesApp: mismatches.length === 0, mismatches };
      const worst = { feather: { max: 0, p99: 0, at: null }, edge: { max: 0, p99: 0, at: null } };
      for (const accent of accentIds) {
        for (const view of SITE_VIEWS) {
          for (const type of ['mp4', 'webm', 'poster']) {
            if (type !== 'poster' && !existsSync(path.join(OUT, `hero-${view}-${accent}.${type}`))) continue;
            const r = await seamCheck(session, view, type, accent, site.css, args.check);
            media.checks[`stage-edge-${view}-${type}-${accent}`] = r;
            for (const [scale, zones] of Object.entries(r)) {
              for (const [zone, v] of Object.entries(zones)) {
                const w = worst[zone];
                if (v && (v.max > w.max || (v.max === w.max && v.p99 > w.p99))) Object.assign(w, { max: v.max, p99: v.p99, at: `${view} ${type} ${accent} ${scale}` });
              }
            }
          }
        }
      }
      media.checks.stageEdgeWorst = worst;
      console.log(`stage edge: worst ${JSON.stringify(worst)}`);
    }

    // Only files that are there, under their plain names or the names site-tools/hash.mjs gave them since, so a run of
    // some parts keeps what it didn't draw.
    media.files = Object.fromEntries(Object.entries(media.files).filter(([file]) => isThere(path.join(PUBLIC, file))).sort(([a], [b]) => a.localeCompare(b)));
    await fs.writeFile(MEDIA_JSON, `${JSON.stringify(media, null, 2)}\n`);
    console.log('Done.');
  } finally {
    await session?.close();
    await fs.rm(work, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

export { appSource, checkApp, fitFraming, stageBackground, lookOf, BOARD, SAFE, SCALE, STRIP, HERO_CLIP };
