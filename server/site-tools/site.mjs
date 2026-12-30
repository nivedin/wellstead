/**
 * The website's address and its pages: canonical and Open Graph URLs, sitemap.xml and robots.txt all come from here, and
 * src/site.test.ts checks every page against it.
 *
 * Workers serves a page at its name without ".html" (html_handling's default, auto-trailing-slash): /privacy is
 * privacy.html, and /privacy.html redirects there. That is the form every link and URL uses.
 *
 * `node site-tools/site.mjs` writes public/sitemap.xml and public/robots.txt.
 */
import { writeFileSync } from 'node:fs';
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const publicDir = new URL('../public/', import.meta.url);
  writeFileSync(new URL('sitemap.xml', publicDir), sitemapXml());
  writeFileSync(new URL('robots.txt', publicDir), robotsTxt());
  console.log('Wrote sitemap.xml and robots.txt.');
}
