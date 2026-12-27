// Pixel helpers for render.mjs: WebGL's read-back (premultiplied, bottom row first) to what the encoders
// and image files take, and comparisons.
import { Buffer } from 'node:buffer';

/** The body, premultiplied and bottom row first as WebGL reads it, over an opaque RGB background, top row first. */
export function over(premultiplied, width, height, background) {
  const out = Buffer.allocUnsafe(width * height * 3);
  for (let y = 0; y < height; y++) {
    let s = (height - 1 - y) * width * 4;
    let d = y * width * 3;
    for (let x = 0; x < width; x++, s += 4, d += 3) {
      const a = premultiplied[s + 3];
      if (a === 255) {
        out[d] = premultiplied[s];
        out[d + 1] = premultiplied[s + 1];
        out[d + 2] = premultiplied[s + 2];
      } else {
        const k = (255 - a) / 255;
        out[d] = Math.min(255, Math.round(premultiplied[s] + background[d] * k));
        out[d + 1] = Math.min(255, Math.round(premultiplied[s + 1] + background[d + 1] * k));
        out[d + 2] = Math.min(255, Math.round(premultiplied[s + 2] + background[d + 2] * k));
      }
    }
  }
  return out;
}

/** Premultiplied and bottom row first, to straight RGBA top row first, `factor` × `factor` pixels averaged into one. */
export function straight(premultiplied, width, height, factor = 1) {
  const w = width / factor;
  const h = height / factor;
  const out = Buffer.alloc(w * h * 4);
  const n = factor * factor;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let j = 0; j < factor; j++) {
        const row = height - 1 - (y * factor + j);
        for (let i = 0; i < factor; i++) {
          const s = (row * width + x * factor + i) * 4;
          r += premultiplied[s];
          g += premultiplied[s + 1];
          b += premultiplied[s + 2];
          a += premultiplied[s + 3];
        }
      }
      const d = (y * w + x) * 4;
      if (a === 0) continue;
      out[d] = Math.min(255, Math.round((r * 255) / a));
      out[d + 1] = Math.min(255, Math.round((g * 255) / a));
      out[d + 2] = Math.min(255, Math.round((b * 255) / a));
      out[d + 3] = Math.round(a / n);
    }
  }
  return out;
}

/** The alpha channel of a premultiplied read-back, bottom row first as it came. */
export const alphaOf = (premultiplied) => {
  const out = Buffer.allocUnsafe(premultiplied.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = premultiplied[i * 4 + 3];
  return out;
};

/** The box round everything not transparent in straight RGBA, in pixels (right and bottom inclusive). */
export function extent(rgba, width, height) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > 2) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return { left, top, right, bottom, width, height };
}

/** Mean and largest per-channel difference, and PSNR, of two buffers of the same layout. */
export function compare(a, b) {
  let sum = 0;
  let squares = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    squares += d * d;
    if (d > max) max = d;
  }
  const mse = squares / a.length;
  return { mean: +(sum / a.length).toFixed(3), max, psnr: mse === 0 ? null : +(10 * Math.log10((255 * 255) / mse)).toFixed(2) };
}

/** A PAM image, which cwebp reads. */
export function pam(pixels, width, height, depth) {
  const type = depth === 4 ? 'RGB_ALPHA' : 'RGB';
  return Buffer.concat([Buffer.from(`P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH ${depth}\nMAXVAL 255\nTUPLTYPE ${type}\nENDHDR\n`), pixels]);
}
