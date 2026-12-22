/**
 * Names every file under public/site/ by its content, name.<8 hex of its sha256>.ext, and rewrites every reference
 * to it in public/: the pages, site.css and site.js, _headers, sitemap.xml and robots.txt. That is what lets
 * _headers serve site/ as immutable. Run it last, after every change to public/; run again, it changes nothing.
 *
 *   node site-tools/hash.mjs [public dir]           rename and rewrite (public dir: ../public from here)
 *   node site-tools/hash.mjs --check [public dir]   change nothing; exit 1 if it would change anything
 *
 * A file under site/ that names others (site.css names the font) is named after its references are rewritten, so
 * its name follows theirs. A file renamed by an earlier run and changed since gets its new name, and references to
 * the old one follow; so does one written again under its plain name (a re-render), which replaces the named copy.
 * A reference to a file that isn't there stops it before it changes anything.
 */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BASE_URL } from './site.mjs';

const args = process.argv.slice(2);
const check = args.includes('--check');
const publicDir = resolve(
  args.find((a) => !a.startsWith('--')) ?? fileURLToPath(new URL('../public/', import.meta.url)),
);

/** Files whose references are rewritten. */
const REWRITTEN = /(\.html|\.css|\.js|^_headers|^sitemap\.xml|^robots\.txt)$/;
const HASHED = /^(.+)\.([0-9a-f]{8})(\.[A-Za-z0-9]+)$/;
const PLAIN = /^(.+)(\.[A-Za-z0-9]+)$/;
/** Before a reference: the start of a line, a quote, a bracket, a space, = or a comma, or the base URL. */
const BEFORE = `(?<=^|[\\s"'(=,]|${escape(BASE_URL)})`;
/** And after it: anything that can't be part of a file name. */
const AFTER = '(?![A-Za-z0-9_.~%+-])';

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function walk(dir, rel = '') {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.')) return [];
    const path = rel ? `${rel}/${entry.name}` : entry.name;
    return entry.isDirectory() ? walk(dir, path) : [path];
  });
}

const hash8 = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 8);
const read = (rel) => readFileSync(join(publicDir, rel));
const isRewritten = (rel) => REWRITTEN.test(posix.basename(rel));

const found = walk(publicDir);
const problems = [];

/** The files under site/ by the path each has before any hash: site/site.css for site/site.1a2b3c4d.css too. */
const copies = new Map();
for (const rel of found.filter((f) => f.startsWith('site/'))) {
  const dir = posix.dirname(rel);
  const name = posix.basename(rel);
  const parts = name.match(HASHED) ?? name.match(PLAIN);
  if (!parts) {
    problems.push(`${rel}: a file in site/ needs an extension`);
    continue;
  }
  const [stem, ext] = parts.length === 4 ? [parts[1], parts[3]] : [parts[1], parts[2]];
  const plain = `${dir}/${stem}${ext}`;
  copies.set(plain, [...(copies.get(plain) ?? []), { rel, dir, stem, ext, hashed: parts.length === 4 }]);
}

/**
 * Every file under site/, by its plain path. A tool that makes a file again (site-tools/media, og.mjs) writes it under
 * its plain name: that file replaces the copy an earlier run named, which is removed.
 */
const site = new Map();
const stale = [];
for (const [plain, list] of copies) {
  const fresh = list.filter((copy) => !copy.hashed);
  if (list.length > 1 && fresh.length !== 1) {
    problems.push(`${list.map((copy) => copy.rel).join(' and ')} are the same file before their hashes`);
    continue;
  }
  const { rel, dir, stem, ext } = list.length > 1 ? fresh[0] : list[0];
  if (list.length > 1) stale.push(...list.filter((copy) => copy.hashed).map((copy) => ({ rel: copy.rel, by: rel })));
  site.set(plain, {
    rel,
    dir,
    stem,
    ext,
    pattern: new RegExp(`${BEFORE}${escape(`/${dir}/${stem}`)}(?:\\.[0-9a-f]{8})?${escape(ext)}${AFTER}`, 'gm'),
  });
}
const files = found.filter((rel) => !stale.some((copy) => copy.rel === rel));

/** Every /site/ path the rewritten files name must be a file. */
const anyReference = new RegExp(`${BEFORE}/site/[^\\s"'()<>,?#*]+`, 'gm');
const known = (path) => {
  const name = posix.basename(path);
  const parts = name.match(HASHED);
  const plain = parts ? `${posix.dirname(path)}/${parts[1]}${parts[3]}` : path;
  return site.has(plain.slice(1));
};
for (const rel of files.filter(isRewritten)) {
  for (const [path] of read(rel).toString('utf8').matchAll(anyReference)) {
    if (!known(path)) problems.push(`${rel} names ${path}, which isn't there`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

/** Each file's new name and, for the rewritten ones, new content, its references' names settled first. */
const settled = new Map();
function settle(plain, chain = []) {
  if (settled.has(plain)) return settled.get(plain);
  if (chain.includes(plain)) {
    throw new Error(`site files name each other in a circle: ${[...chain, plain].join(' → ')}`);
  }
  const file = site.get(plain);
  let bytes = read(file.rel);
  let content;
  if (isRewritten(file.rel)) {
    content = rewrite(bytes.toString('utf8'), [...chain, plain], plain);
    bytes = Buffer.from(content, 'utf8');
  }
  const result = { rel: `${file.dir}/${file.stem}.${hash8(bytes)}${file.ext}`, content };
  settled.set(plain, result);
  return result;
}

function rewrite(text, chain = [], self = null) {
  let out = text;
  for (const [plain, file] of site) {
    if (plain === self) continue;
    file.pattern.lastIndex = 0;
    if (!file.pattern.test(out)) continue;
    const to = `/${settle(plain, chain).rel}`;
    out = out.replace(file.pattern, to);
  }
  return out;
}

const changes = [];
// Removed first: the file that replaces one may come to the same name.
for (const { rel, by } of stale) {
  changes.push(`remove ${rel}, which ${by} replaces`);
  if (!check) unlinkSync(join(publicDir, rel));
}
for (const [plain, file] of site) {
  const { rel, content } = settle(plain);
  const rewritten = content !== undefined && content !== read(file.rel).toString('utf8');
  if (rel === file.rel && !rewritten) continue;
  changes.push(rel === file.rel ? `rewrite ${rel}` : `${file.rel} → ${rel}${rewritten ? ' (rewritten)' : ''}`);
  if (check) continue;
  if (rewritten) {
    writeFileSync(join(publicDir, rel), content);
    if (rel !== file.rel) unlinkSync(join(publicDir, file.rel));
  } else {
    renameSync(join(publicDir, file.rel), join(publicDir, rel));
  }
}
for (const rel of files.filter((f) => isRewritten(f) && !f.startsWith('site/'))) {
  const text = read(rel).toString('utf8');
  const content = rewrite(text);
  if (content === text) continue;
  changes.push(`rewrite ${rel}`);
  if (!check) writeFileSync(join(publicDir, rel), content);
}

if (check) {
  if (changes.length) {
    console.error(`Not named by content yet; node site-tools/hash.mjs would:\n${changes.join('\n')}`);
    process.exit(1);
  }
  console.log(`Every file in site/ is named by its content (${site.size} files).`);
} else {
  console.log(changes.length ? changes.join('\n') : `Nothing to change (${site.size} files).`);
}
