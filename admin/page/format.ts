const DAY = 86_400_000;
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthDayYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export const grouped = (n: number) => Math.round(n).toLocaleString('en-US');

/** Exact below ten thousand, then 105.6K, 50M, 25B. */
export const short = (n: number) => (Math.abs(n) < 10_000 ? grouped(n) : compact.format(n));

/** For an axis: 500, 1.5K, 120K. */
export const tick = (n: number) => (Math.abs(n) < 1000 ? String(n) : compact.format(n));

/** 412 KB, 18.9 MB, 5 GB: decimal units, as Cloudflare counts them. */
export function bytes(n: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000;
    i++;
  }
  return `${i === 0 ? n : Number(n.toFixed(1))} ${units[i]}`;
}

/** Dec 18, with the year when it isn't this one. Every time here is UTC, as Cloudflare's days are. */
export const day = (at: number, now: number) =>
  (new Date(at).getUTCFullYear() === new Date(now).getUTCFullYear() ? monthDay : monthDayYear).format(at);

/** 17:15 */
export const clock = (at: number) => new Date(at).toISOString().slice(11, 16);

export function ago(at: number | null, now: number): string {
  if (at === null) return 'Never';
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  if (minutes < 48 * 60) return 'Yesterday';
  return day(at, now);
}

export const startOfDay = (at: number) => at - (at % DAY);

export function initials(name: string, email: string): string {
  const words = (name || email.split('@')[0]).split(/[\s._-]+/).filter(Boolean);
  const first = (word: string | undefined) => (word ? Array.from(word)[0] : '');
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '')).toUpperCase() || '?';
}

/** 0.18 ms, 7.4 ms, 38 ms, 2.3 s */
export function ms(n: number): string {
  if (n >= 1000) return `${Number((n / 1000).toFixed(1))} s`;
  if (n >= 10) return `${Math.round(n)} ms`;
  if (n >= 1) return `${Number(n.toFixed(1))} ms`;
  return `${Number(n.toFixed(2))} ms`;
}

/** 32 s, 4.8 min, 2.1 h */
export function seconds(n: number): string {
  if (n >= 3600) return `${Number((n / 3600).toFixed(1))} h`;
  if (n >= 60) return `${Number((n / 60).toFixed(1))} min`;
  return `${Math.round(n)} s`;
}
