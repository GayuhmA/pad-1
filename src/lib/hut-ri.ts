import { jakartaToday } from './lomba-date';

export const INDEPENDENCE_YEAR = 1945;

/**
 * Returns the current calendar year in the Asia/Jakarta timezone.
 */
export function getCurrentJakartaYear(now = new Date()): number {
  return Number(jakartaToday(now).slice(0, 4));
}

/**
 * Returns the Indonesian Independence Day anniversary number for the given date
 * (e.g. 81 in 2026, 82 in 2027).
 */
export function getHutRiNumber(now = new Date()): number {
  return getCurrentJakartaYear(now) - INDEPENDENCE_YEAR;
}

/**
 * Splits a banner headline so a "ke-<number>" segment can be styled in primary red.
 */
export function splitBannerTitleHighlight(title: string): {
  prefix: string;
  highlight: string | null;
  suffix: string;
} {
  const match = title.match(/^(.*?)(\bke-\d+\b)(.*)$/i);
  if (!match) {
    return { prefix: title, highlight: null, suffix: '' };
  }
  return {
    prefix: match[1],
    highlight: match[2],
    suffix: match[3],
  };
}

