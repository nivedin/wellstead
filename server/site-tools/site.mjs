/**
 * The website's address, its pages, and what the home page shows of the 3D body: canonical and Open Graph URLs,
 * sitemap.xml, robots.txt, the lift strip and the accent media map all come from here, and src/site.test.ts checks
 * every page against it.
 *
 * Workers serves a page at its name without ".html" (html_handling's default, auto-trailing-slash): /privacy is
 * privacy.html, and /privacy.html redirects there. That is the form every link and URL uses.
 *
 * `node site-tools/site.mjs` writes public/sitemap.xml and public/robots.txt, and in public/index.html the lift strip
 * (between <!-- lifts:start --> and <!-- lifts:end -->) and the accent media map (between <!-- accent-media:start -->
 * and <!-- accent-media:end -->), from site-tools/media.json's lifts once it has made them for every accent. It writes
 * the files' plain names: run site-tools/hash.mjs after it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Where the site lives until it has a domain of its own. Every absolute URL in public/ starts with it. */
export const BASE_URL = 'https://dailygoals-api.nivedinp.workers.dev';

export const APP_STORE_URL = 'https://apps.apple.com/app/id6837964170';

/** The pages, in the sitemap's order. */
export const PAGES = [
  { path: '/', file: 'index.html' },
  { path: '/privacy', file: 'privacy.html' },
  { path: '/terms', file: 'terms.html' },
  { path: '/support', file: 'support.html' },
];

/** What a browser gets, with status 404, for a path that names no file (`not_found_handling` in wrangler.jsonc). */
export const NOT_FOUND_FILE = '404.html';

export const sitemapXml = () =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...PAGES.map((page) => `  <url><loc>${BASE_URL}${page.path}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');

export const robotsTxt = () => ['User-agent: *', 'Allow: /', '', `Sitemap: ${BASE_URL}/sitemap.xml`, ''].join('\n');

/** The accents, in the picker's order (src/constants/accents.ts). Burgundy is the default, and what the markup names. */
export const ACCENTS = ['burgundy', 'ember', 'amber', 'forest', 'teal', 'ocean', 'indigo', 'plum'];

/** The 3D rep's views, as the app has them for Bench Press (Barbell): 3/4, Side and Top. */
export const VIEWS = ['q', 'side', 'top'];

/** The 3D reps the page plays as videos: the How-To's. (The hero is live: site-tools/hero.) */
export const STAGES = ['howto'];

/**
 * The lift strip since build 6, in its order: the clip, the app's plainest name for it (src/lib/exercise-clips.ts), and
 * the two lines the app's Full Workout card writes for it, the name without its equipment over the equipment's label
 * (Pull-Up, with none in its name, is Bodyweight there). The slug is the app's slug() of the name.
 * Once media.json has the lifts for every accent, its list wins; this one fills in a second line it leaves empty.
 */
export const LIFTS = [
  { clip: 'bench_press', name: 'Bench Press (Barbell)', lines: ['Bench Press', 'Barbell'] },
  { clip: 'squat', name: 'Squat (Barbell)', lines: ['Squat', 'Barbell'] },
  { clip: 'pull_up', name: 'Pull-Up', lines: ['Pull-Up', 'Bodyweight'] },
  { clip: 'chest_fly_db', name: 'Chest Fly (Dumbbell)', lines: ['Chest Fly', 'Dumbbell'] },
  { clip: 'deadlift', name: 'Deadlift (Barbell)', lines: ['Deadlift', 'Barbell'] },
  { clip: 'lat_pulldown', name: 'Lat Pulldown (Cable)', lines: ['Lat Pulldown', 'Cable'] },
  { clip: 'hip_thrust', name: 'Hip Thrust (Barbell)', lines: ['Hip Thrust', 'Barbell'] },
  { clip: 'overhead_press', name: 'Overhead Press (Barbell)', lines: ['Overhead Press', 'Barbell'] },
  { clip: 'leg_press', name: 'Leg Press (Machine)', lines: ['Leg Press', 'Machine'] },
  { clip: 'lateral_raise', name: 'Lateral Raise (Dumbbell)', lines: ['Lateral Raise', 'Dumbbell'] },
  { clip: 'triceps_pushdown', name: 'Triceps Pushdown (Cable)', lines: ['Triceps Pushdown', 'Cable'] },
  { clip: 'bent_over_row', name: 'Bent-Over Row (Barbell)', lines: ['Bent-Over Row', 'Barbell'] },
  { clip: 'bulgarian_split_squat', name: 'Bulgarian Split Squat (Dumbbell)', lines: ['Bulgarian Split Squat', 'Dumbbell'] },
  { clip: 'bicep_curl', name: 'Bicep Curl (Dumbbell)', lines: ['Bicep Curl', 'Dumbbell'] },
].map((lift) => ({ ...lift, slug: slug(lift.name) }));

/** As the app's slug() (src/db/exercise-library.ts): "Bench Press (Barbell)" is bench-press-barbell. */
export function slug(name) {
  return name
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Every file of the 3D body, by accent: what site.js swaps in when the accent changes. Plain names. */
export function accentMedia(lifts = LIFTS) {
  const byAccent = (file) => Object.fromEntries(ACCENTS.map((accent) => [accent, file(accent)]));
  const stage = (set) =>
    byAccent((accent) =>
      Object.fromEntries(
        VIEWS.map((view) => [
          view,
          Object.fromEntries(['poster', 'webm', 'mp4'].map((kind) => [kind, `/site/media/${set}-${view}-${accent}.${kind === 'poster' ? 'webp' : kind}`])),
        ]),
      ),
    );
  return {
    hero: byAccent((accent) => `/site/media/hero-${accent}.webp`),
    howto: stage('howto'),
    lift: Object.fromEntries(lifts.map((lift) => [lift.slug, byAccent((accent) => `/site/media/lift-${lift.slug}-${accent}.webp`)])),
    body: byAccent((accent) => `/site/media/body-card-${accent}.webp`),
  };
}

/**
 * The strip's lifts from media.json (its "lifts", each with slug, name, lines and clip), once it has made them for
 * every accent: its order, slugs, names and lines. Before that, LIFTS.
 */
export function liftsFrom(media) {
  const files = Object.keys(media?.files ?? {});
  const perAccent = files.some((file) => /\/lift-.+-burgundy\.webp$/.test(file));
  const list = media?.lifts?.length ? media.lifts : media?.clips;
  if (!perAccent || !Array.isArray(list) || !list.length) return LIFTS;
  return list.map((clip) => {
    const known = LIFTS.find((lift) => lift.slug === clip.slug);
    const lines = [clip.lines?.[0] || known?.lines[0], clip.lines?.[1] || known?.lines[1]];
    if (!clip.slug || !clip.name || !lines[0] || !lines[1]) {
      throw new Error(
        `media.json's clip ${clip.slug ?? clip.name}: no name or equipment line. Add it to LIFTS in site-tools/site.mjs, ` +
          'with the equipment label the app gives it (src/lib/labels.ts, equipmentLabel).',
      );
    }
    return { clip: clip.clip ?? known?.clip, name: clip.name, lines, slug: clip.slug };
  });
}

/** "Bent-Over Row" as in a sentence, "Bent-over row"; proper adjectives keep their capital. */
const PROPER = new Set(['Bulgarian', 'Romanian']);
const sentence = (text) =>
  text
    .split(' ')
    .map((word, i) => (PROPER.has(word) ? word : i === 0 ? word[0] + word.slice(1).toLowerCase() : word.toLowerCase()))
    .join(' ');

/** A tile's alt text: "Bench press on the body", with the equipment first where two lifts share a name. */
export function liftAlt(lift, lifts = LIFTS) {
  const shared = lifts.filter((other) => other.lines[0] === lift.lines[0]).length > 1;
  return `${shared ? `${lift.lines[1]} ${lift.lines[0].toLowerCase()}` : sentence(lift.lines[0])} on the body`;
}

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The strip's tiles, then the same again for the seamless loop, hidden from assistive tech. Burgundy, as no script. */
export function liftsHtml(lifts = LIFTS, indent = '        ') {
  const media = accentMedia(lifts);
  const tile = (lift, copy) =>
    `${indent}<figure class="lift${copy ? ' copy' : ''}"${copy ? ' aria-hidden="true"' : ''}><div class="lift-img">` +
    `<img class="am" src="${media.lift[lift.slug].burgundy}" alt="${copy ? '' : escapeHtml(liftAlt(lift, lifts))}" ` +
    `width="200" height="200" loading="lazy" decoding="async" data-lift="${lift.slug}"></div>` +
    `<figcaption><span class="ln">${escapeHtml(lift.lines[0])}</span><span class="le">${escapeHtml(lift.lines[1])}</span></figcaption></figure>`;
  return [...lifts.map((lift) => tile(lift, false)), ...lifts.map((lift) => tile(lift, true))].join('\n');
}

/** The accent media map as a JSON data block, which site.js reads. Every URL is whole, so hash.mjs can rename it. */
export function accentMediaHtml(lifts = LIFTS) {
  const json = JSON.stringify(accentMedia(lifts)).replace(/</g, '\\u003c');
  return `<script type="application/json" id="accent-media">${json}</script>`;
}

export const MARKERS = {
  lifts: ['<!-- lifts:start -->', '<!-- lifts:end -->'],
  media: ['<!-- accent-media:start -->', '<!-- accent-media:end -->'],
};

/** `html` with what sits between `start` and `end` replaced by `inner`, on lines of its own. */
export function replaceBetween(html, [start, end], inner) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`index.html has no ${start} … ${end}`);
  const lineStart = html.lastIndexOf('\n', to) + 1;
  return `${html.slice(0, from + start.length)}\n${inner}\n${html.slice(lineStart)}`;
}

/** index.html with the strip and the accent media map made again from `lifts`. */
export function indexWith(html, lifts = LIFTS) {
  return replaceBetween(replaceBetween(html, MARKERS.lifts, liftsHtml(lifts)), MARKERS.media, accentMediaHtml(lifts));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const publicDir = new URL('../public/', import.meta.url);
  const mediaJson = new URL('media.json', import.meta.url);
  writeFileSync(new URL('sitemap.xml', publicDir), sitemapXml());
  writeFileSync(new URL('robots.txt', publicDir), robotsTxt());
  const lifts = liftsFrom(existsSync(mediaJson) ? JSON.parse(readFileSync(mediaJson, 'utf8')) : null);
  const index = new URL('index.html', publicDir);
  writeFileSync(index, indexWith(readFileSync(index, 'utf8'), lifts));
  console.log(`Wrote sitemap.xml, robots.txt and index.html's ${lifts.length} lifts and accent media. Now run hash.mjs.`);
}
