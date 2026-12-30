// The types of site.mjs, for src/site.test.ts.
export const BASE_URL: string;
export const APP_STORE_URL: string;
export const PAGES: readonly { path: string; file: string }[];
export const NOT_FOUND_FILE: string;
export function sitemapXml(): string;
export function robotsTxt(): string;
