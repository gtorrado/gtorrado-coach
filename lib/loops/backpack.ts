/**
 * v3: backpack commutes, detected instead of asked. A weekday easy run that starts near home and ends well away
 * from it (point to point, not a loop) is GT running to the office with a bag. GT can correct it with one tap in the review.
 */
export type Pt = { lat: number; lon: number };
export type CommuteRun = { id: number; date: string; easy: boolean; start: Pt | null; end: Pt | null };

/** Straight-line distance in km. */
export function km(a: Pt, b: Pt): number {
  const r = (x: number) => (x * Math.PI) / 180, R = 6371;
  const dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/** Home: the median start of GT's runs (most start from the front door). Needs 5 runs with GPS. */
export function homeFrom(starts: Pt[]): Pt | null {
  if (starts.length < 5) return null;
  return { lat: median(starts.map((p) => p.lat)), lon: median(starts.map((p) => p.lon)) };
}

const weekday = (d: string) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w >= 1 && w <= 5; };

export function isBackpackCommute(r: CommuteRun, home: Pt | null): boolean {
  if (!home || !r.easy || !r.start || !r.end || !weekday(r.date)) return false;
  return km(r.start, home) <= 1.5 && km(r.end, home) >= 3 && km(r.start, r.end) >= 3;
}

export type BackpackTag = { id: number; date: string; on: boolean };
/** The review's tag, offered on weekday easy runs only. */
export function backpackTag(a: { id: number; name?: string; te_label?: string }, date: string, on: boolean | null): BackpackTag | null {
  return weekday(date) && looksEasy(a.name, a.te_label) ? { id: a.id, date, on: on === true } : null;
}

/** Runna titles easy runs "Easy Run"; Garmin labels them aerobic base or recovery. */
export const looksEasy = (name: string | null | undefined, teLabel: string | null | undefined) =>
  /\beasy\b|recovery/i.test(name ?? "") || /AEROBIC_BASE|RECOVERY/.test(teLabel ?? "");
