// The types of site.mjs, for src/site.test.ts.
export const BASE_URL: string;
export const APP_STORE_URL: string;
export const PAGES: readonly { path: string; file: string }[];
export const NOT_FOUND_FILE: string;
export function sitemapXml(): string;
export function robotsTxt(): string;

export type Lift = { clip?: string; name: string; lines: [string, string]; slug: string };
export type StageFiles = { poster: string; webm: string; mp4: string };
export type AccentMedia = {
  hero: Record<string, Record<string, StageFiles>>;
  howto: Record<string, Record<string, StageFiles>>;
  lift: Record<string, Record<string, string>>;
  body: Record<string, string>;
};

export const ACCENTS: readonly string[];
export const VIEWS: readonly string[];
export const STAGES: readonly ('hero' | 'howto')[];
export const LIFTS: readonly Lift[];
export function slug(name: string): string;
export function accentMedia(lifts?: readonly Lift[]): AccentMedia;
export function liftsFrom(media: unknown): Lift[];
export function liftAlt(lift: Lift, lifts?: readonly Lift[]): string;
export function liftsHtml(lifts?: readonly Lift[], indent?: string): string;
export function accentMediaHtml(lifts?: readonly Lift[]): string;
export const MARKERS: { lifts: [string, string]; media: [string, string] };
export function replaceBetween(html: string, markers: readonly [string, string], inner: string): string;
export function indexWith(html: string, lifts?: readonly Lift[]): string;
