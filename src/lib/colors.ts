const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);

const toHex = (values: number[]) =>
  `#${values
    .map((v) =>
      Math.round(Math.min(Math.max(v, 0), 1) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** The colour with each channel scaled: below 1 is darker. */
export const dimmed = (color: string, by: number) => toHex(channels(color).map((v) => v * by));

/** `color` laid at `alpha` over `base`, as it shows. */
export const over = (base: string, color: string, alpha: number) => {
  const below = channels(base);
  return toHex(channels(color).map((v, i) => v * alpha + below[i] * (1 - alpha)));
};

const luminance = (color: string) => {
  const [r, g, b] = channels(color).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG's contrast ratio of two opaque colours: 4.5 or more for text to read. */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** CIELAB, D65: lightness and two colour axes, where equal steps look about equally different. */
const lab = (color: string) => {
  const [r, g, b] = channels(color).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};

/** How different two colours look (CIE76 ΔE): about 2 is barely seen, past 15 they're plainly two colours. */
export const difference = (a: string, b: string) => {
  const [x, y] = [lab(a), lab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
