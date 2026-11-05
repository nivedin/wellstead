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

/** `color` moved `amount` of the way to `other`. */
export const mixed = (color: string, other: string, amount: number) => {
  const to = channels(other);
  return toHex(channels(color).map((v, i) => v + (to[i] - v) * amount));
};

/** The colour turned `degrees` around the hue wheel. Lightness and saturation hold. */
export function hueShifted(color: string, degrees: number) {
  const [r, g, b] = channels(color);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  if (range === 0) return color;
  const lightness = (max + min) / 2;
  const saturation = range / (1 - Math.abs(2 * lightness - 1));
  const sextant = max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  const hue = sextant * 60 + degrees;
  const amount = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (((n + hue / 30) % 12) + 12) % 12;
    return lightness - amount * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return toHex([channel(0), channel(8), channel(4)]);
}
