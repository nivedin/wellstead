/** The lights of a grainy gradient and the near-black they sit on, as hex. */
export type GradientColors = { base: string; left: string; right: string; low: string };

export type Accent = {
  name: string;
  /** On light pages, and the fill behind white text in both themes. */
  light: string;
  /** Text and icons on dark pages. */
  dark: string;
  gradient: GradientColors;
};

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
  plum: {
    name: 'Plum',
    light: '#7A2A8C',
    dark: '#C77DDB',
    gradient: { base: '#110514', left: '#8E30A3', right: '#BC6DD2', low: '#F0D2F7' },
  },
} satisfies Record<string, Accent>;

export type AccentId = keyof typeof accents;

export const isAccentId = (id: string | undefined): id is AccentId => id != null && id in accents;
