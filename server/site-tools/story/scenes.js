/**
 * The app's own scenes on a canvas: the lifter under the bar, with plates that load, and a body whose muscles each
 * light by themselves. Places are points of the app's 390 × 844 stage, and the arithmetic is the app's (src/lib/one).
 */
// eslint-disable-next-line import/no-unresolved -- build.mjs makes it, from the app's pictures
import { ART } from 'story:art';

import { BESIDE, HELD, hull, ring, spot } from '@/lib/one/camera';
import { END, loaded, pictured, reload, SHOULDER, slideAt, SLEEVE } from '@/lib/one/iron';
import { numberDrop, withBar } from '@/lib/one/lifts';

export { loaded, reload };

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
/** How far `s` is from `a` to `b`, eased. */
export const seg = (s, a, b) => {
  const t = clamp((s - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const sheet = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

/** What one side of a 20 kg bar needs, the largest first. */
export function platesFor(kg) {
  let left = (kg - 20) / 2;
  const on = [];
  for (const plate of [25, 20, 15, 10, 5, 2.5]) for (; left >= plate - 1e-6; left -= plate) on.push(plate);
  return on;
}

const fetched = new Map();
const original = (name) => {
  if (!fetched.has(name)) {
    const image = new Image();
    image.src = ART[name].src;
    fetched.set(name, image.decode().then(() => image));
  }
  return fetched.get(name);
};
/** Lets the page draw between two pieces of work. */
export const breathe = () => new Promise((done) => { setTimeout(done, 0); });

/** A canvas over one part of the app's stage, as big as its box on the page; `draw` gets its context in stage points. */
export class Stage {
  constructor(canvas, [x, y, w, h]) {
    Object.assign(this, { canvas, x, y, w, h, c: canvas.getContext('2d') });
  }
  fit(height, ratio = Math.min(devicePixelRatio || 1, 2)) {
    this.k = (height / this.h) * ratio;
    this.canvas.width = Math.round(this.w * this.k);
    this.canvas.height = Math.round(this.h * this.k);
    this.was = '';
  }
  /** Nothing is drawn while `key` stays the same. */
  draw(key, fn) {
    if (key === this.was) return;
    this.was = key;
    const { c, k } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(k, 0, 0, k, -this.x * k, -this.y * k);
    fn(c);
  }
}

const plate = (end, weight) => `${end}-kg-${String(weight).replace('.', '_')}`;

/** The bench press. `draw` draws `p` of the way down the rep, `t` ms into the plates' change. */
export async function bench() {
  const names = Object.keys(ART).filter((name) => /^(bench|near|far)-/.test(name));
  const art = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await original(name)])));
  const put = (c, name) => c.drawImage(art[name], ...ART[name].at);
  const sleeve = (c, end, from, to) => {
    c.save();
    c.beginPath();
    hull([...ring(from, SLEEVE + 0.0006), ...ring(to, SLEEVE + (Math.abs(to) > END ? 0.009 : 0.0006))]).forEach((p) => c.lineTo(p.x, p.y));
    c.clip();
    put(c, `${end}-sleeve`);
    c.restore();
  };
  // The shade a plate throws on the one behind it.
  const shade = (c, at, r, alpha) => {
    const z = HELD[2] - r * 0.05;
    const [o, y, up] = [spot(BESIDE, at, HELD[1], z), spot(BESIDE, at, HELD[1] + 0.01, z), spot(BESIDE, at, HELD[1], z + 0.01)];
    const by = 113 * r;
    c.save();
    c.transform((y.x - o.x) * by, (y.y - o.y) * by, (up.x - o.x) * by, (up.y - o.y) * by, o.x, o.y);
    const dark = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [stop, a] of [[0, 0.62], [0.8, 0.62], [0.89, 0.26], [1, 0]]) dark.addColorStop(stop, `rgba(0,0,0,${a})`);
    c.globalAlpha *= alpha;
    c.fillStyle = dark;
    c.beginPath();
    c.arc(0, 0, 1, 0, 7);
    c.fill();
    c.restore();
  };
  const end = (c, side, slides, t) => {
    const near = side === 1;
    const name = near ? 'near' : 'far';
    const tip = END + 0.03;
    sleeve(c, name, side * (SHOULDER - 0.03), side * tip);
    const order = slides.map((s) => ({ s, ...slideAt(s, t) })).sort((a, b) => side * (a.s.at + a.off - b.s.at - b.off));
    order.forEach(({ s, off, alpha }, i) => {
      const picture = plate(name, s.weight);
      if (!art[picture] || alpha <= 0) return;
      const inner = SHOULDER + s.at + off;
      const face = near ? inner + s.w : inner;
      const home = pictured(s, 'kg') - (near ? 0 : s.w);
      const [a, b] = [spot(BESIDE, side * home, HELD[1], HELD[2]), spot(BESIDE, side * face, HELD[1], HELD[2])];
      if (near && i > 0 && off < 0.04) shade(c, inner, s.r, alpha * (1 - off / 0.04));
      c.save();
      c.translate(b.x, b.y);
      c.scale(b.k / a.k, b.k / a.k);
      c.translate(-a.x, -a.y);
      c.globalAlpha *= alpha;
      put(c, picture);
      c.restore();
      if (alpha > 0.5 && (near || face - SHOULDER > 0.002)) sleeve(c, name, side * face, near ? tip : -SHOULDER);
    });
  };
  const held = (c, shoulder, p, fn) => {
    c.save();
    for (const move of withBar('bench', shoulder, p)) {
      if (move.scale) c.scale(move.scale, move.scale);
      else c.translate(move.translateX ?? 0, move.translateY ?? 0);
    }
    fn();
    c.restore();
  };
  return {
    draw(c, { p = 0, slides, t = 1e4, figures }) {
      held(c, -SHOULDER, p, () => end(c, -1, slides, t));
      c.fillStyle = '#fff';
      c.letterSpacing = '0px';
      c.font = '700 232px Inter';
      const size = 232 * Math.min(1, 262 / (c.measureText(figures).width * 0.93));
      const y = 303 + numberDrop('bench', p);
      c.font = `700 ${size}px Inter`;
      c.letterSpacing = `${-size * 0.05}px`;
      const wide = c.measureText(figures).width;
      c.fillText(figures, 203 - wide / 2, y);
      c.letterSpacing = '0px';
      c.font = '600 23px Inter';
      c.fillStyle = 'rgba(235,235,245,.62)';
      c.fillText('kg', 213 + wide / 2, y - size * 0.727 + 17);
      put(c, `bench-${Math.round(clamp(p) * 14)}`);
      held(c, SHOULDER, p, () => end(c, 1, slides, t));
    },
  };
}

/**
 * A body with its muscles lit one by one: `body` is its picture, `hot` the same with every muscle lit, `mask` the
 * masks' name. `draw` takes how much each muscle glows, by its place in the masks: three to a picture, in its red,
 * green and blue.
 */
export async function figure({ body, hot, mask, muscles }) {
  const [base, lit] = await Promise.all([original(body), original(hot)]);
  const parts = {};
  // A phone shows it smaller, and has less room for them.
  const fine = innerWidth < 600 ? 2 / 3 : 1;
  for (const m of muscles) {
    const image = await original(`${mask}-${Math.floor(m / 3)}`);
    const small = sheet(image.width, image.height);
    const c = small.getContext('2d', { willReadFrequently: true });
    c.drawImage(image, 0, 0);
    const all = c.getImageData(0, 0, small.width, small.height);
    for (let i = 0; i < all.data.length; i += 4) all.data[i + 3] = all.data[i + (m % 3)];
    c.putImageData(all, 0, 0);
    parts[m] = sheet(lit.width * fine, lit.height * fine);
    const { width, height } = parts[m];
    const to = parts[m].getContext('2d');
    to.drawImage(small, 0, 0, width, height);
    to.globalCompositeOperation = 'source-in';
    to.drawImage(lit, 0, 0, width, height);
    await breathe();
  }
  const { at } = ART[body];
  return {
    draw(c, glow) {
      c.drawImage(base, ...at);
      for (const m of muscles) {
        c.globalAlpha = clamp(glow[m] ?? 0);
        c.drawImage(parts[m], ...at);
      }
      c.globalAlpha = 1;
    },
  };
}
