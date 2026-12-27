import { createContext, use } from 'react';
import { useColorScheme } from 'react-native';

/** The workout's own page, ink and surfaces by night and by day. The accent comes from `useColors()`. */
const papers = {
  dark: {
    page: '#000000',
    ink: '#FFFFFF',
    dim: 'rgba(255, 255, 255, 0.62)',
    /** Fainter than `dim`: headings, last time's numbers; and what's still to come. */
    faint: 'rgba(255, 255, 255, 0.42)',
    off: 'rgba(255, 255, 255, 0.17)',
    /** The light that falls on the page behind what's in hand. */
    pool: 'rgba(255, 255, 255, 0.1)',
    /** A round button on the page, and what it lights up to under a finger. */
    quiet: 'rgba(255, 255, 255, 0.11)',
    press: 'rgba(255, 255, 255, 0.2)',
    /** What there's a few things along to choose from, and what's under the one chosen, or each of those chosen. */
    track: 'rgba(255, 255, 255, 0.07)',
    chosen: 'rgba(255, 255, 255, 0.17)',
    chosenShadow: '0 0 0 rgba(0, 0, 0, 0)',
    line: 'rgba(255, 255, 255, 0.1)',
    sheet: '#151517',
    menu: '#29292D',
    menuShadow: '0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 18px 60px rgba(0, 0, 0, 0.5)',
    /** The one main button, its ink and its light; and while resting, when skipping isn't the thing to do. */
    go: 'linear-gradient(#FFFFFF, #F0ECEB)',
    goInk: '#0B0B0C',
    goDim: 'rgba(11, 11, 12, 0.6)',
    goGlow: '0 0 44px rgba(255, 255, 255, 0.17), 0 0 120px rgba(255, 255, 255, 0.12)',
    hush: '#1C1C1E',
    /** The button that throws something away. White reads on it, by night and by day. */
    bad: '#E5342B',
  },
  light: {
    page: '#F2F2F7',
    ink: '#131316',
    dim: 'rgba(52, 52, 60, 0.78)',
    faint: 'rgba(60, 60, 67, 0.5)',
    off: 'rgba(60, 60, 67, 0.18)',
    pool: 'rgba(255, 255, 255, 0.95)',
    quiet: 'rgba(118, 118, 128, 0.15)',
    press: 'rgba(118, 118, 128, 0.3)',
    track: 'rgba(118, 118, 128, 0.13)',
    chosen: '#FFFFFF',
    chosenShadow: '0 1px 4px rgba(20, 20, 40, 0.09)',
    line: 'rgba(60, 60, 67, 0.16)',
    sheet: '#FFFFFF',
    menu: '#FBFBFD',
    menuShadow: '0 0 0 0.5px rgba(0, 0, 0, 0.1), 0 18px 60px rgba(20, 20, 40, 0.2)',
    go: 'linear-gradient(#26262A, #101012)',
    goInk: '#FFFFFF',
    goDim: 'rgba(255, 255, 255, 0.68)',
    goGlow: '0 12px 34px rgba(20, 20, 30, 0.22)',
    hush: '#E0E0E6',
    bad: '#D9291F',
  },
};

export type Paper = (typeof papers)['dark'];

/** What's inside is by night whatever the phone's own is, as the first screen of all. */
export const Night = createContext(false);

export const usePaper = (): Paper & { dark: boolean } => {
  const scheme = useColorScheme();
  const dark = use(Night) || scheme === 'dark';
  return { ...papers[dark ? 'dark' : 'light'], dark };
};
