import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACCENTS,
  accentMedia,
  APP_STORE_URL,
  BASE_URL,
  indexWith,
  LIFTS,
  liftAlt,
  liftsFrom,
  NOT_FOUND_FILE,
  PAGES,
  robotsTxt,
  sitemapXml,
  slug,
  type AccentMedia,
} from '../site-tools/site.mjs';

/**
 * The website in public/, as Workers serves it: what every page carries, that every reference finds its file, that
 * every file in site/ is named by its content (site-tools/hash.mjs), and what the headers and the 404 promise.
 * SITE_PUBLIC points it at another copy of public/, such as one hash.mjs has run on.
 */
const PUBLIC = process.env.SITE_PUBLIC ?? fileURLToPath(new URL('../public/', import.meta.url));
const HASH_SCRIPT = fileURLToPath(new URL('../site-tools/hash.mjs', import.meta.url));
/** What site-tools/media made, once it has: the 3D files for every accent and the strip's lifts. */
const MEDIA_JSON = fileURLToPath(new URL('../site-tools/media.json', import.meta.url));
const WRANGLER = fileURLToPath(new URL('../wrangler.jsonc', import.meta.url));

/** The only other addresses the site names, and where. */
const LINKS_OUT: Record<string, string[]> = {
  'privacy.html': [
    'https://www.cloudflare.com/privacypolicy/',
    'https://www.apple.com/legal/privacy/',
    'https://www.anthropic.com/legal/privacy',
    'https://policies.google.com/privacy',
    'https://myaccount.google.com/permissions',
    'https://www.revenuecat.com/privacy',
  ],
  'terms.html': ['https://reportaproblem.apple.com', 'https://support.google.com/googleplay/answer/2479637'],
  'licenses/inter.txt': ['https://github.com/rsms/inter', 'http://scripts.sil.org/OFL'],
};
/** On every page: the footer's body-model credit links its licence, as CC BY-SA 4.0 asks. */
const EVERY_PAGE_LINKS_OUT = ['https://creativecommons.org/licenses/by-sa/4.0/'];
/** Names, not links: JSON-LD's vocabulary and the XML namespaces of the SVGs and the sitemap. */
const NAMESPACES = [
  'https://schema.org',
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xhtml',
  'http://www.sitemaps.org/schemas/sitemap/0.9',
];

const HASHED = /^(.+)\.([0-9a-f]{8})(\.[A-Za-z0-9]+)$/;
const BINARY = /\.(bin|webp|png|jpe?g|gif|avif|ico|mp4|webm|woff2?)$/;

function walk(dir: string, rel = ''): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((entry) => {
    const path = rel ? `${rel}/${entry.name}` : entry.name;
    return entry.isDirectory() ? walk(dir, path) : [path];
  });
}

const files = walk(PUBLIC);
const text = (rel: string) => readFileSync(join(PUBLIC, rel), 'utf8');
const sha256 = (data: string | Buffer, encoding: 'hex' | 'base64') =>
  createHash('sha256').update(data).digest(encoding);
const pageFiles = files.filter((f) => f.endsWith('.html') && !f.includes('/'));
const siteFiles = files.filter((f) => f.startsWith('site/'));

const between = (html: string, start: string, end: string) => {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  return from < 0 || to < 0 ? null : html.slice(from, to + end.length);
};
const metas = (html: string) =>
  new Map([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)">/g)].map((m) => [m[1], m[2]]));
const links = (html: string) => [...html.matchAll(/<link rel="([^"]+)" href="([^"]+)"([^>]*)>/g)];
const inlineScripts = (html: string) =>
  [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .filter((m) => !/\ssrc=|application\/(ld\+)?json/.test(m[1] ?? ''))
    .map((m) => m[2]);
/** The data blocks a page carries for site.js (#accent-media), parsed. */
const dataBlocks = (html: string): unknown[] =>
  [...html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
/** Every string in a parsed JSON value. */
const leaves = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(leaves) : [];
/** /site/ paths without their content hashes, as site-tools/site.mjs writes them before hash.mjs runs. */
const unhash = (source: string) =>
  source.replace(/(\/site\/[^\s"'()<>,]*?)\.[0-9a-f]{8}(\.[A-Za-z0-9]+)(?![A-Za-z0-9_.~%+-])/g, '$1$2');
/** A stylesheet's innermost rules, comments dropped: each selector and its declarations. */
const cssRules = (css: string) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim().replace(/\s+/g, ' '),
    body: m[2],
  }));
const ids = (html: string) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

/** public/_headers: each URL pattern's headers, by lower-case name. */
function headerRules(source: string) {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  for (const line of source.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      assert.ok(!rules.has(line.trim()), `_headers: ${line.trim()} twice`);
      current = new Map();
      rules.set(line.trim(), current);
      continue;
    }
    const at = line.indexOf(':');
    assert.ok(current && at > 0, `_headers: "${line}" belongs to no URL pattern`);
    current.set(line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim());
  }
  return rules;
}
const headers = headerRules(text('_headers'));
const csp = new Map(
  (headers.get('/*')?.get('content-security-policy') ?? '')
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .filter((d) => d[0])
    .map(([name, ...values]) => [name, values]),
);

/** A local path as Workers serves it: the file, and the fragment it must find there. */
function resolvePath(url: string): { file: string | null; fragment: string } {
  const [beforeHash, fragment = ''] = url.split('#');
  const path = decodeURI(beforeHash.split('?')[0]);
  if (path === '/' || path === '') return { file: 'index.html', fragment };
  const rel = path.slice(1);
  if (rel.endsWith('.html')) return { file: null, fragment }; // Workers redirects these: name the page without it
  if (files.includes(rel)) return { file: rel, fragment };
  if (files.includes(`${rel}.html`)) return { file: `${rel}.html`, fragment };
  if (rel.endsWith('/') && files.includes(`${rel}index.html`)) return { file: `${rel}index.html`, fragment };
  return { file: null, fragment };
}

/** Every local reference in a file: [the reference as written, its path]. Base-URL links count as local. */
function references(rel: string): [string, string][] {
  const source = text(rel);
  const found: string[] = [];
  const self = `/${rel === 'index.html' ? '' : rel.replace(/\.html$/, '')}`;
  if (rel.endsWith('.html')) {
    for (const m of source.matchAll(/\s([a-z][a-z0-9-]*)=(?:"([^"]*)"|'([^']*)')/g)) {
      const [name, value] = [m[1], m[2] ?? m[3]];
      if (name === 'srcset') found.push(...value.split(',').map((s) => s.trim().split(/\s+/)[0]));
      else if (name === 'href' && value.startsWith('#')) found.push(`${self}${value}`);
      else if (['href', 'src', 'poster', 'action', 'content'].includes(name) || name.startsWith('data-')) {
        found.push(value);
      }
    }
    for (const block of dataBlocks(source)) found.push(...leaves(block));
  }
  if (rel.endsWith('.css')) {
    for (const m of source.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) found.push(m[2]);
  }
  for (const m of source.matchAll(/https?:\/\/[^\s"'<>()\\]+/g)) found.push(m[0]);
  const local: [string, string][] = [];
  for (const ref of new Set(found)) {
    if (ref.startsWith(`${BASE_URL}/`)) local.push([ref, ref.slice(BASE_URL.length)]);
    else if (ref.startsWith('/') && !ref.startsWith('//')) local.push([ref, ref]);
  }
  return local;
}

const referencing = files.filter((f) => /\.(html|css|js|xml|txt)$/.test(f) || f === '_headers');

describe('the site', () => {
  test('its pages are the sitemap’s and the 404', () => {
    assert.deepEqual(pageFiles.toSorted(), [...PAGES.map((p) => p.file), NOT_FOUND_FILE].toSorted());
  });

  test('every local reference finds its file, and every fragment its id', () => {
    const broken: string[] = [];
    for (const rel of referencing) {
      for (const [ref, path] of references(rel)) {
        const { file, fragment } = resolvePath(path);
        if (!file) broken.push(`${rel}: ${ref}`);
        else if (fragment && !ids(text(file)).has(fragment)) broken.push(`${rel}: ${ref} (no id="${fragment}")`);
      }
    }
    assert.deepEqual(broken, []);
  });

  test('every file in site/ is named by its content', () => {
    const wrong = siteFiles.filter((rel) => {
      const parts = rel.split('/').pop()!.match(HASHED);
      return !parts || parts[2] !== sha256(readFileSync(join(PUBLIC, rel)), 'hex').slice(0, 8);
    });
    assert.deepEqual(wrong, [], 'run node site-tools/hash.mjs');
  });

  test('every file in site/ is used', () => {
    const used = new Set(referencing.flatMap((rel) => references(rel).map(([, path]) => resolvePath(path).file)));
    assert.deepEqual(siteFiles.filter((rel) => !used.has(rel)), []);
  });

  test('every page has the same nav and footer, byte for byte', () => {
    const index = text('index.html');
    for (const [start, end] of [
      ['<!-- nav:start -->', '<!-- nav:end -->'],
      ['<!-- footer:start -->', '<!-- footer:end -->'],
    ]) {
      const block = between(index, start, end);
      assert.ok(block, `index.html has ${start}`);
      for (const rel of pageFiles) assert.equal(between(text(rel), start, end), block, `${rel}: ${start}`);
    }
  });

  test('the nav and footer show the mark, /site/mark.svg, at its own shape', () => {
    const index = text('index.html');
    for (const [start, end] of [
      ['<!-- nav:start -->', '<!-- nav:end -->'],
      ['<!-- footer:start -->', '<!-- footer:end -->'],
    ]) {
      const img = between(index, start, end)?.match(/<img src="(\/site\/mark(?:\.[0-9a-f]{8})?\.svg)" alt="" width="(\d+)" height="(\d+)"/);
      assert.ok(img, `${start}: the mark`);
      const viewBox = text(resolvePath(img[1]).file!).match(/viewBox="([^"]+)"/)?.[1].trim().split(/[\s,]+/).map(Number);
      assert.ok(viewBox?.length === 4, `${img[1]}: a viewBox`);
      const ratio = Number(img[2]) / Number(img[3]) / (viewBox[2] / viewBox[3]);
      assert.ok(Math.abs(ratio - 1) < 0.03, `${start}: ${img[2]} × ${img[3]} is the mark's shape, ${viewBox[2]} × ${viewBox[3]}`);
    }
  });

  test('nothing names the old mark or the Muscles card', () => {
    for (const rel of referencing) assert.doesNotMatch(text(rel), /card-muscles|\/mark(\.[0-9a-f]{8})?\.png/, rel);
  });

  test('every page has its title, description, canonical, Open Graph tags and Smart App Banner', () => {
    const appId = APP_STORE_URL.match(/id(\d+)$/)![1];
    const titles = new Set<string>();
    const imageAlts = new Set<string>();
    for (const page of [...PAGES, { path: null, file: NOT_FOUND_FILE }]) {
      const html = text(page.file);
      const meta = metas(html);
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
      assert.ok(title && !titles.has(title), `${page.file}: a title of its own`);
      titles.add(title);
      assert.ok(meta.get('description'), `${page.file}: description`);
      assert.equal(meta.get('apple-itunes-app'), `app-id=${appId}`, `${page.file}: Smart App Banner`);
      assert.equal(meta.get('og:type'), 'website', page.file);
      assert.equal(meta.get('og:site_name'), 'Wellstead', page.file);
      assert.equal(meta.get('og:title'), title, page.file);
      assert.equal(meta.get('og:description'), meta.get('description'), page.file);
      const image = meta.get('og:image') ?? '';
      assert.ok(image.startsWith(`${BASE_URL}/`), `${page.file}: og:image is absolute`);
      assert.match(image.slice(BASE_URL.length), /^\/site\/og(\.[0-9a-f]{8})?\.jpg$/, `${page.file}: og:image`);
      assert.equal(meta.get('og:image:width'), '1200', page.file);
      assert.equal(meta.get('og:image:height'), '630', page.file);
      assert.equal(meta.get('twitter:card'), 'summary_large_image', page.file);
      // The share image says what it shows, the same everywhere, as it is the same image.
      const imageAlt = meta.get('og:image:alt') ?? '';
      assert.ok(imageAlt.trim(), `${page.file}: og:image:alt`);
      assert.equal(meta.get('twitter:image:alt'), imageAlt, `${page.file}: twitter:image:alt`);
      imageAlts.add(imageAlt);
      const canonical = links(html).filter((l) => l[1] === 'canonical');
      if (page.path === null) {
        // Served at whatever path was asked for: no address of its own, and kept out of search.
        assert.equal(canonical.length, 0, `${page.file}: no canonical`);
        assert.equal(meta.get('og:url'), undefined, `${page.file}: no og:url`);
        assert.equal(meta.get('robots'), 'noindex', `${page.file}: noindex`);
      } else {
        assert.deepEqual(canonical.map((l) => l[2]), [`${BASE_URL}${page.path}`], `${page.file}: canonical`);
        assert.equal(meta.get('og:url'), `${BASE_URL}${page.path}`, `${page.file}: og:url`);
        assert.equal(meta.get('robots'), undefined, page.file);
      }
    }
    assert.equal(imageAlts.size, 1, 'one og:image:alt on every page');
  });

  test('the App Store badges never move: nothing around them rises in', () => {
    // Apple's badge is never animated, so neither it nor anything holding it carries data-rise.
    const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
    for (const rel of pageFiles) {
      const html = text(rel).replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
      const open: { name: string; rises: boolean }[] = [];
      let badges = 0;
      for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
        const [, closing, name, attrs] = m;
        if (closing) {
          const at = open.map((e) => e.name).lastIndexOf(name);
          if (at >= 0) open.length = at;
          continue;
        }
        const rises = /\sdata-rise(\s|=|$)/.test(attrs);
        if (/\sclass="([^"]* )?badge( [^"]*)?"/.test(attrs)) {
          badges++;
          assert.ok(!rises && !open.some((e) => e.rises), `${rel}: badge ${badges} sits inside data-rise`);
        }
        if (!VOID.test(name.toLowerCase()) && !attrs.trimEnd().endsWith('/')) open.push({ name, rises });
      }
      if (rel === 'index.html') assert.equal(badges, 2, 'the hero’s and the download card’s');
    }
  });

  test('every page preloads the font and runs the one inline script the CSP allows', () => {
    const allowed = csp.get('script-src') ?? [];
    const scripts = new Set<string>();
    for (const rel of pageFiles) {
      const html = text(rel);
      const preload = links(html).filter(
        (l) => l[1] === 'preload' && /^\/site\/fonts\/inter(\.[0-9a-f]{8})?\.woff2$/.test(l[2]),
      );
      assert.equal(preload.length, 1, `${rel}: font preload`);
      assert.match(preload[0][3], /\sas="font" type="font\/woff2" crossorigin/, `${rel}: font preload`);
      const inline = inlineScripts(html);
      assert.equal(inline.length, 1, `${rel}: one inline script`);
      scripts.add(inline[0]);
      const hash = `'sha256-${sha256(inline[0], 'base64')}'`;
      assert.ok(allowed.includes(hash), `${rel}: the CSP allows its inline script`);
      assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=/, `${rel}: no inline styles or handlers`);
    }
    assert.equal(scripts.size, 1, 'the same inline script on every page');
  });

  test('the home page’s JSON-LD parses, and claims nothing it shouldn’t', () => {
    const blocks = [...text('index.html').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1);
    const app = JSON.parse(blocks[0][1]);
    assert.equal(app['@context'], 'https://schema.org');
    assert.equal(app['@type'], 'MobileApplication');
    assert.equal(app.name, 'Wellstead');
    assert.equal(app.operatingSystem, 'iOS');
    assert.equal(app.url, `${BASE_URL}/`);
    assert.equal(app.installUrl, APP_STORE_URL);
    assert.deepEqual(app.offers, { '@type': 'Offer', price: '0', priceCurrency: 'USD' });
    assert.equal(app.aggregateRating, undefined);
    assert.equal(app.review, undefined);
    assert.ok(resolvePath(String(app.image).slice(BASE_URL.length)).file, 'its image is a file');
  });

  test('no absolute URL but the base URL, the App Store link, and the pages’ and the licence’s own links', () => {
    const strays: string[] = [];
    for (const rel of files.filter((f) => !BINARY.test(f))) {
      for (const [url] of text(rel).matchAll(/https?:\/\/[^\s"'<>()\\]+/g)) {
        const ok =
          url.startsWith(`${BASE_URL}/`) ||
          url === APP_STORE_URL ||
          NAMESPACES.includes(url) ||
          (pageFiles.includes(rel) && EVERY_PAGE_LINKS_OUT.includes(url)) ||
          LINKS_OUT[rel]?.includes(url);
        if (!ok) strays.push(`${rel}: ${url}`);
      }
    }
    assert.deepEqual(strays, []);
  });

  test('sitemap.xml and robots.txt list the pages from site.mjs, and agree', () => {
    assert.equal(text('sitemap.xml'), sitemapXml(), 'node site-tools/site.mjs writes it');
    assert.equal(text('robots.txt'), robotsTxt(), 'node site-tools/site.mjs writes it');
    const sitemap = [...text('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.deepEqual(sitemap, PAGES.map((p) => `${BASE_URL}${p.path}`));
    for (const page of PAGES) assert.equal(resolvePath(page.path).file, page.file);
    const robots = text('robots.txt');
    assert.deepEqual([...robots.matchAll(/^Sitemap: (.+)$/gm)].map((m) => m[1]), [`${BASE_URL}/sitemap.xml`]);
    const disallowed = [...robots.matchAll(/^Disallow: *(\S+)/gm)].map((m) => m[1]);
    for (const page of PAGES) {
      assert.ok(!disallowed.some((d) => page.path.startsWith(d)), `robots.txt lets ${page.path} be crawled`);
    }
  });

  test('_headers: the CSP, the security headers, and immutable caching for site/ only', () => {
    const all = headers.get('/*');
    assert.ok(all, '_headers has a /* rule');
    assert.deepEqual(csp.get('default-src'), ["'self'"]);
    assert.deepEqual(csp.get('img-src'), ["'self'", 'data:']);
    // site.js plays each video from a blob: Workers' static assets answer a range request with the whole file.
    assert.deepEqual(csp.get('media-src'), ["'self'", 'blob:']);
    for (const directive of ['font-src', 'style-src', 'base-uri', 'form-action']) {
      assert.deepEqual(csp.get(directive), ["'self'"], directive);
    }
    assert.deepEqual(csp.get('frame-ancestors'), ["'none'"]);
    assert.deepEqual(csp.get('object-src'), ["'none'"]);
    assert.equal(all.get('x-content-type-options'), 'nosniff');
    assert.equal(all.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(all.get('permissions-policy') ?? '', /camera=\(\)/);
    assert.equal(headers.get('/site/*')?.get('cache-control'), 'public, max-age=31536000, immutable');
    // Workers joins a header two matching rules set: Cache-Control anywhere else would spoil site/'s.
    const others = [...headers].filter(([pattern, rule]) => pattern !== '/site/*' && rule.has('cache-control'));
    assert.deepEqual(others.map(([pattern]) => pattern), []);
  });

  test('a browser visiting a path that isn’t a file gets 404.html; anything else still reaches the Worker', () => {
    // Workers serves not_found_handling's 404.html to navigations, without the Worker, from compatibility date
    // 2025-04-01 (assets_navigation_prefers_asset_serving); the app's and the stores' requests aren't navigations.
    // run_worker_first: true would send those visits to the Worker instead, and a list of paths would answer every
    // path off it without the Worker (404.html, or 405 to a POST), the API's too.
    const config = parseJsonc(readFileSync(WRANGLER, 'utf8')) as {
      compatibility_date: string;
      compatibility_flags?: string[];
      assets: { directory: string; not_found_handling?: string; run_worker_first?: unknown };
    };
    assert.equal(config.assets.directory, './public');
    assert.equal(config.assets.not_found_handling, '404-page');
    assert.equal(config.assets.run_worker_first, undefined, 'run_worker_first beside not_found_handling');
    assert.ok(config.compatibility_date >= '2025-04-01');
    assert.ok(!config.compatibility_flags?.includes('assets_navigation_has_no_effect'));
    assert.ok(files.includes(NOT_FOUND_FILE));
  });
});

/** wrangler.jsonc as JSON: its comments and trailing commas dropped, its strings left alone. */
function parseJsonc(source: string): unknown {
  let out = '';
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '"') {
      const string = /"(?:[^"\\]|\\.)*"/y;
      string.lastIndex = i;
      const [match] = string.exec(source)!;
      out += match;
      i += match.length - 1;
    } else if (source.startsWith('//', i)) {
      i = source.indexOf('\n', i) - 1;
      if (i < 0) break;
    } else if (source.startsWith('/*', i)) {
      i = source.indexOf('*/', i + 2) + 1;
      if (i < 1) break;
    } else {
      out += source[i];
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

describe('the 3D body, in every accent', () => {
  const html = text('index.html');
  const map = dataBlocks(html)[0] as AccentMedia;
  const media = existsSync(MEDIA_JSON) ? (JSON.parse(readFileSync(MEDIA_JSON, 'utf8')) as { files?: object }) : null;
  const lifts = liftsFrom(media);
  const tiles = [...html.matchAll(/<figure class="lift"><div class="lift-img"><img ([^>]*)>/g)].map((m) => m[1]);
  const copies = [...html.matchAll(/<figure class="lift copy" aria-hidden="true"><div class="lift-img"><img ([^>]*)>/g)];
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
  const css = text(siteFiles.find((f) => /^site\/site(\.[0-9a-f]{8})?\.css$/.test(f))!);

  test('index.html carries the accent media map and nothing else for site.js', () => {
    assert.equal(dataBlocks(html).length, 1);
    assert.match(html, /<!-- accent-media:start -->\n<script type="application\/json" id="accent-media">/);
  });

  test('every accent has every file the page can ask for, named as agreed', () => {
    // Named literally, so hash.mjs renames them: /site/media/howto-<view>-<accent>.webp, .webm and .mp4,
    // lift-<slug>-<accent>.webp and body-card-<accent>.webp; and the hero's stills, hero-<accent>.webp.
    assert.deepEqual(JSON.parse(unhash(JSON.stringify(map))), accentMedia(lifts));
    const missing = leaves(map).filter((url) => !resolvePath(url).file);
    assert.deepEqual(missing, [], 'site-tools/media makes them');
    // And against what site-tools/media says it made, once its media.json names files by accent.
    if (media?.files && Object.keys(media.files).some((f) => /lift-.+-burgundy\.webp$/.test(f))) {
      const made = new Set(Object.keys(media.files).map((f) => basename(unhash(`/site/media/${basename(f)}`))));
      assert.deepEqual(leaves({ ...map, hero: null }).filter((url) => !made.has(basename(unhash(url)))), [], 'in media.json');
    }
  });

  test('without the script the page shows burgundy’s files, the first view, and loads no video', () => {
    for (const set of ['howto'] as const) {
      const video = html.match(new RegExp(`data-stage="${set}"[\\s\\S]*?(<video [^>]*>)([\\s\\S]*?)</video>`));
      assert.ok(video, `${set}: its video`);
      const files = map[set].burgundy.q;
      assert.equal(attr(video[1], 'poster'), files.poster, `${set}: poster`);
      assert.equal(attr(video[1], 'preload'), 'none', `${set}: preload`);
      assert.match(video[1], /\sclass="rep-video am"/, set);
      assert.deepEqual([...video[2].matchAll(/<source src="([^"]+)"/g)].map((m) => m[1]), [files.webm, files.mp4], set);
      assert.doesNotMatch(video[1], /\sdata-(q|side|top)-/, `${set}: its files are in #accent-media`);
    }
    const preload = links(html).filter((l) => l[1] === 'preload' && /\sas="image"/.test(l[3]));
    assert.deepEqual(preload.map((l) => l[2]), [map.hero.burgundy], 'the hero’s still is preloaded');
    for (const tag of [...tiles, ...copies.map((m) => m[1])]) {
      assert.equal(attr(tag, 'src'), map.lift[attr(tag, 'data-lift')!]?.burgundy, tag);
      assert.match(tag, /^class="am" /, tag);
    }
    const body = html.match(/<img class="unc-body am"( [^>]*)>/)?.[1] ?? '';
    assert.equal(attr(body, 'src'), map.body.burgundy);
    assert.match(body, /\sdata-body(\s|$)/);
  });

  test('each rep is named by its stage, whether its video can play or not, and the videos say nothing', () => {
    // Chrome names a video with no source "Unable to play media.", so the name sits on the box that holds it.
    const js = text(siteFiles.find((f) => /^site\/site(\.[0-9a-f]{8})?\.js$/.test(f))!);
    for (const set of ['howto'] as const) {
      const stage = html.match(new RegExp(`<div class="${set}-stage"( [^>]*)>`))?.[1] ?? '';
      assert.equal(attr(stage, 'role'), 'img', `${set}: role`);
      assert.ok(attr(stage, 'aria-label')?.trim(), `${set}: aria-label`);
      const video = html.match(new RegExp(`<div class="${set}-stage"[\\s\\S]*?(<video [^>]*>)`))?.[1] ?? '';
      assert.equal(attr(video, 'aria-hidden'), 'true', `${set}: the video is hidden`);
      assert.equal(attr(video, 'aria-label'), undefined, `${set}: the video has no name`);
    }
    assert.doesNotMatch(js, /removeAttribute\(['"]aria-hidden['"]\)/, 'site.js never shows a video to assistive tech');
  });

  test('the hero: a named stage holding burgundy’s still, and the dust over it', () => {
    const hero = html.match(/<section class="hero"[\s\S]*?<\/section>/)?.[0] ?? '';
    const stage = hero.match(/<div class="hero-stage"( [^>]*)>/)?.[1] ?? '';
    assert.equal(attr(stage, 'role'), 'img');
    assert.ok(attr(stage, 'aria-label')?.trim());
    const still = hero.match(/<img class="hero-still am"( [^>]*)>/)?.[1] ?? '';
    assert.equal(attr(still, 'src'), map.hero.burgundy);
    assert.equal(attr(still, 'alt'), '');
    assert.match(still, /\sdata-hero(\s|$)/);
    const dust = hero.match(/<canvas class="dust"( [^>]*)>/)?.[1] ?? '';
    assert.match(unhash(attr(dust, 'data-src') ?? ''), /^\/site\/hero\.js$/);
    assert.match(unhash(attr(dust, 'data-body') ?? ''), /^\/site\/hero-body\.bin$/);
    assert.equal(attr(dust, 'aria-hidden'), 'true');
    // three.js is in hero.js, under its MIT licence, which must come with it.
    assert.match(text(resolvePath(attr(dust, 'data-src')!).file!), /^\/\* three\.js: \/licenses\/three\.txt \*\//);
    assert.match(text('licenses/three.txt'), /The MIT License[\s\S]*three\.js authors/);
  });

  test('the strip: build 6’s lifts, twice for the loop, 10 s each, as site-tools/site.mjs writes it', () => {
    assert.equal(unhash(indexWith(html, lifts)), unhash(html), 'node site-tools/site.mjs writes the strip and the map');
    assert.deepEqual(tiles.map((tag) => attr(tag, 'data-lift')), lifts.map((lift) => lift.slug));
    assert.deepEqual(copies.map((m) => attr(m[1], 'data-lift')), lifts.map((lift) => lift.slug));
    assert.ok(copies.every((m) => attr(m[1], 'alt') === ''), 'the copies are hidden from assistive tech');
    assert.ok(tiles.every((tag) => attr(tag, 'alt')), 'every lift has its alt text');
    const speed = css.match(/\.js \.track \{ animation: lifts calc\(var\(--lifts, (\d+)\) \* 10s\) linear infinite; \}/);
    assert.ok(speed, 'site.css: 10 s a lift');
    assert.equal(Number(speed[1]), lifts.length, 'site.css: the strip’s length before site.js sets it');
  });

  test('no CSS filter on the 3D body or anything holding it; the stills take their accent’s SVG filter', () => {
    assert.doesNotMatch(css, /--filter-|var\(--filter/);
    const filtered = cssRules(css).filter((rule) => /(^|[;\s])filter\s*:/.test(rule.body));
    const stills = filtered.map((rule) => {
      const accent = rule.selector.match(/^\[data-accent="([a-z]+)"\] \.screen img, \[data-accent="\1"\] \.scard$/)?.[1];
      assert.ok(accent, `${rule.selector}: a filter, on no still`);
      assert.match(rule.body, new RegExp(`^\\s*filter: url\\(#still-${accent}\\);\\s*$`), rule.selector);
      return accent;
    });
    assert.deepEqual(stills.toSorted(), ACCENTS.filter((accent) => accent !== 'burgundy').toSorted());
    // The 3D body is never a still: no "am" in a phone's screen, and none a share card.
    const am = [...html.matchAll(/<(img|video) ([^>]*)>/g)].filter((m) => /\sclass="([^"]* )?am( [^"]*)?"/.test(` ${m[2]}`));
    assert.equal(am.length, 2 + tiles.length + copies.length + 1, 'the hero, the How-To rep, the strip and the Up Next body');
    for (const m of am) assert.doesNotMatch(m[2], /scard/, m[2]);
    for (const screen of html.matchAll(/<div class="screen"[^>]*>([\s\S]*?)<\/div>/g)) {
      assert.doesNotMatch(screen[1], /class="([^"]* )?am[ "]|data-lift|data-body|rep-video/, 'a screen holds stills only');
    }
  });

  test('the stills’ SVG filters sit between the still-filters markers, one for every accent but burgundy', () => {
    const block = between(html, '<!-- still-filters:start -->', '<!-- still-filters:end -->');
    assert.ok(block, 'index.html has <!-- still-filters:start --> and <!-- still-filters:end -->');
    const svg = block.match(/<svg\s[^>]*>/)?.[0] ?? '';
    for (const part of ['width="0"', 'height="0"', 'aria-hidden="true"']) assert.ok(svg.includes(part), `${svg}: ${part}`);
    const missing = ACCENTS.filter((a) => a !== 'burgundy' && !new RegExp(`<filter [^>]*id="still-${a}"`).test(block));
    assert.deepEqual(missing, [], 'paste site-tools/still-filters.svg between the markers');
  });
});

describe('site-tools/site.mjs', () => {
  test('slug() is the app’s', () => {
    assert.equal(slug('Bench Press (Barbell)'), 'bench-press-barbell');
    assert.equal(slug('Pull-Up'), 'pull-up');
    assert.equal(slug("Farmer's Walk (Dumbbell)"), 'farmers-walk-dumbbell');
  });

  test('LIFTS: build 6’s strip, each named as the app names it, over its equipment', () => {
    assert.deepEqual(
      LIFTS.map((lift) => lift.clip),
      ['bench_press', 'squat', 'pull_up', 'chest_fly_db', 'deadlift', 'lat_pulldown', 'hip_thrust', 'overhead_press',
        'leg_press', 'lateral_raise', 'triceps_pushdown', 'bent_over_row', 'bulgarian_split_squat', 'bicep_curl'],
    );
    for (const lift of LIFTS) {
      assert.equal(lift.slug, slug(lift.name));
      const equipment = lift.name.match(/ \((.+)\)$/)?.[1] ?? 'Bodyweight';
      assert.deepEqual(lift.lines, [lift.name.replace(/ \(.+\)$/, ''), equipment], lift.name);
    }
    assert.equal(liftAlt(LIFTS[0]), 'Bench press on the body');
    assert.equal(liftAlt(LIFTS.find((lift) => lift.clip === 'bent_over_row')!), 'Bent-over row on the body');
    assert.equal(liftAlt(LIFTS.find((lift) => lift.clip === 'bulgarian_split_squat')!), 'Bulgarian split squat on the body');
  });

  test('the strip is LIFTS until media.json has every accent, then media.json’s, with the equipment it leaves out', () => {
    assert.deepEqual(liftsFrom(null), LIFTS);
    // Burgundy only, as before every accent: LIFTS. Every accent but no lifts yet (still rendering): LIFTS.
    const old = { files: { 'site/media/lift-squat-barbell.webp': {} }, clips: [{ slug: 'squat-barbell', name: 'Squat (Barbell)' }] };
    assert.deepEqual(liftsFrom(old), LIFTS);
    const files = { 'site/media/lift-pull-up-burgundy.webp': {} };
    assert.deepEqual(liftsFrom({ files, lifts: [] }), LIFTS);
    const made = liftsFrom({
      files,
      lifts: [
        { slug: 'pull-up', name: 'Pull-Up', lines: ['Pull-Up', ''], clip: 'pull_up' },
        { slug: 'goblet-squat-dumbbell', name: 'Goblet Squat (Dumbbell)', lines: ['Goblet Squat', 'Dumbbell'] },
      ],
    });
    assert.deepEqual(made.map((lift) => [lift.slug, lift.lines]), [
      ['pull-up', ['Pull-Up', 'Bodyweight']],
      ['goblet-squat-dumbbell', ['Goblet Squat', 'Dumbbell']],
    ]);
    assert.throws(() => liftsFrom({ files, lifts: [{ slug: 'dips', name: 'Dips', lines: ['Dips', ''] }] }), /dips/);
  });
});

describe('site-tools/hash.mjs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-hash-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (rel: string, content: string) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  };
  const get = (rel: string) => readFileSync(join(dir, rel), 'utf8');
  const run = (...args: string[]) => spawnSync(process.execPath, [HASH_SCRIPT, ...args, dir], { encoding: 'utf8' });
  const h8 = (content: string) => sha256(content, 'hex').slice(0, 8);
  const tree = () => walk(dir).toSorted();

  test('names each file by its content, a stylesheet after the files it names, and rewrites every reference', () => {
    put(
      'index.html',
      `<link rel="stylesheet" href="/site/a.css"><img src="/site/img/b.png">` +
        `<meta property="og:image" content="${BASE_URL}/site/img/b.png">`,
    );
    put('site/a.css', '@font-face { src: url("/site/f.woff2"); }');
    put('site/f.woff2', 'font');
    put('site/img/b.png', 'png');
    put('_headers', '/site/*\n  Cache-Control: public, max-age=31536000, immutable\n');
    assert.equal(run('--check').status, 1);
    const plain = ['_headers', 'index.html', 'site/a.css', 'site/f.woff2', 'site/img/b.png'];
    assert.deepEqual(tree(), plain, '--check changes nothing');

    assert.equal(run().status, 0);
    const font = `site/f.${h8('font')}.woff2`;
    const png = `site/img/b.${h8('png')}.png`;
    const css = `@font-face { src: url("/${font}"); }`;
    const sheet = `site/a.${h8(css)}.css`;
    assert.deepEqual(tree(), ['_headers', 'index.html', sheet, font, png].toSorted());
    assert.equal(get(sheet), css);
    assert.equal(
      get('index.html'),
      `<link rel="stylesheet" href="/${sheet}"><img src="/${png}">` +
        `<meta property="og:image" content="${BASE_URL}/${png}">`,
    );
    assert.equal(get('_headers'), '/site/*\n  Cache-Control: public, max-age=31536000, immutable\n');
  });

  test('changes nothing the second time, and --check passes', () => {
    const before = tree().map((rel) => [rel, get(rel)]);
    const again = run();
    assert.equal(again.status, 0);
    assert.match(again.stdout, /Nothing to change/);
    assert.deepEqual(tree().map((rel) => [rel, get(rel)]), before);
    assert.equal(run('--check').status, 0);
  });

  test('a renamed file changed since gets a new name, and the names that follow from it change too', () => {
    const font = tree().find((rel) => rel.startsWith('site/f.'))!;
    writeFileSync(join(dir, font), 'font 2');
    assert.equal(run('--check').status, 1);
    assert.equal(run().status, 0);
    const css = `@font-face { src: url("/site/f.${h8('font 2')}.woff2"); }`;
    assert.ok(tree().includes(`site/a.${h8(css)}.css`));
    assert.match(get('index.html'), new RegExp(`href="/site/a\\.${h8(css)}\\.css"`));
    assert.equal(run('--check').status, 0);
  });

  test('a file made again under its plain name replaces the copy an earlier run named', () => {
    const old = tree().find((rel) => rel.startsWith('site/img/b.'))!;
    put('site/img/b.png', 'png 2');
    assert.equal(run('--check').status, 1);
    assert.ok(tree().includes(old) && tree().includes('site/img/b.png'), '--check changes nothing');
    assert.equal(run().status, 0);
    const png = `site/img/b.${h8('png 2')}.png`;
    assert.deepEqual(tree().filter((rel) => rel.startsWith('site/img/')), [png]);
    assert.ok(get('index.html').includes(`<img src="/${png}">`));
    assert.ok(get('index.html').includes(`content="${BASE_URL}/${png}"`));
    assert.equal(run('--check').status, 0);
  });

  test('a reference to a file that isn’t there stops it before it changes anything', () => {
    put('site/new.svg', '<svg/>');
    put('index.html', `${get('index.html')}<img src="/site/missing.png">`);
    const before = tree();
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /index\.html names \/site\/missing\.png/);
    assert.deepEqual(tree(), before);
  });
});
