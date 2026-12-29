/** The lights of a grainy gradient and the near-black they sit on, as hex. */
export type GradientColors = { base: string; left: string; right: string; low: string };

export type Accent = {
  name: string;
  /** On light pages, and the fill behind white text in both themes. */
  light: string;
  /** Text and icons on dark pages. */
  dark: string;
  gradient: GradientColors;
  /** It's two colours: what's lit is the gradient's `right` where it's bright, and its `left` where it's dark. */
  blends?: true;
};

/** Six to a row in Settings: the plain ones round the colour wheel, then the blends. */
export const accents = {
  burgundy: {
    name: 'Burgundy',
    light: '#8C1D40',
    dark: '#E0607E',
    gradient: { base: '#14050B', left: '#B0244F', right: '#D9506F', low: '#FFC9D3' },
  },
  ember: {
    name: 'Ember',
    light: '#B23A12',
    dark: '#F0814F',
    gradient: { base: '#170804', left: '#BF4413', right: '#E8743C', low: '#FFD6BF' },
  },
  amber: {
    name: 'Amber',
    light: '#8F5A00',
    dark: '#E8A93B',
    gradient: { base: '#140D02', left: '#B37400', right: '#E2A32F', low: '#FFE7B3' },
  },
  gold: {
    name: 'Gold',
    light: '#786000',
    dark: '#E6CB3F',
    gradient: { base: '#121003', left: '#B89A14', right: '#DCC138', low: '#FFF3B5' },
  },
  lime: {
    name: 'Lime',
    light: '#4C6B00',
    dark: '#B2D944',
    gradient: { base: '#0B1103', left: '#7FA61C', right: '#A6CC3E', low: '#EAF8C0' },
  },
  forest: {
    name: 'Forest',
    light: '#1F6B45',
    dark: '#4FC587',
    gradient: { base: '#04120B', left: '#1F7D4F', right: '#44B57B', low: '#C4F2D8' },
  },
  teal: {
    name: 'Teal',
    light: '#0F6E75',
    dark: '#3FC1C9',
    gradient: { base: '#031112', left: '#0F7F87', right: '#37B1B9', low: '#BDEFF2' },
  },
  ocean: {
    name: 'Ocean',
    light: '#1F5FA8',
    dark: '#64A8F0',
    gradient: { base: '#050D18', left: '#2069BC', right: '#5599E6', low: '#CCE2FB' },
  },
  indigo: {
    name: 'Indigo',
    light: '#4A3FB5',
    dark: '#9488F0',
    gradient: { base: '#0A0817', left: '#5145C8', right: '#8679EA', low: '#DAD5FB' },
  },
  violet: {
    name: 'Violet',
    light: '#6A2DC7',
    dark: '#B48CF9',
    gradient: { base: '#0D0618', left: '#7F42DE', right: '#A679F4', low: '#E5D7FD' },
  },
  plum: {
    name: 'Plum',
    light: '#7A2A8C',
    dark: '#C77DDB',
    gradient: { base: '#110514', left: '#8E30A3', right: '#BC6DD2', low: '#F0D2F7' },
  },
  rose: {
    name: 'Rose',
    light: '#B01E6E',
    dark: '#F274B5',
    gradient: { base: '#15040D', left: '#CC3080', right: '#EA66A9', low: '#FFD0E6' },
  },
  flame: {
    name: 'Flame',
    light: '#B4400C',
    dark: '#FA8A45',
    gradient: { base: '#170903', left: '#DB4A18', right: '#F5B92E', low: '#FFE9B8' },
    blends: true,
  },
  sunset: {
    name: 'Sunset',
    light: '#B5226B',
    dark: '#F47AAE',
    gradient: { base: '#17050E', left: '#D22C7C', right: '#F7A43C', low: '#FFDDBA' },
    blends: true,
  },
  dusk: {
    name: 'Dusk',
    light: '#4B3CC4',
    dark: '#978BF6',
    gradient: { base: '#0A0718', left: '#4C3FE0', right: '#F27CC0', low: '#FBD3EA' },
    blends: true,
  },
  aurora: {
    name: 'Aurora',
    light: '#5A34C4',
    dark: '#A48BF7',
    gradient: { base: '#080A16', left: '#6A3FE0', right: '#40D08C', low: '#C6F5DD' },
    blends: true,
  },
  lagoon: {
    name: 'Lagoon',
    light: '#1F56C0',
    dark: '#6CA6F8',
    gradient: { base: '#040C1A', left: '#2559E0', right: '#3AD4C6', low: '#C5F5EF' },
    blends: true,
  },
  meadow: {
    name: 'Meadow',
    light: '#0B6F68',
    dark: '#3FC2B4',
    gradient: { base: '#04110F', left: '#0E8F86', right: '#B6DC3C', low: '#E9F8C2' },
    blends: true,
  },
} satisfies Record<string, Accent>;

export type AccentId = keyof typeof accents;

export const isAccentId = (id: string | undefined): id is AccentId => id != null && id in accents;

/** An accent at its brightest, which what's long in it runs to: on dark pages, or a blend's other colour. */
export const brightOf = (id: AccentId) => {
  const { dark, gradient, blends }: Accent = accents[id];
  return blends ? gradient.right : dark;
};
