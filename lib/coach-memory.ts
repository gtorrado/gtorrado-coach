/**
 * v3 step 7: coach memory, visible and editable. "What the coach knows": GT's body, the plan's rules and
 * preferences (seeded from the knowledge docs and decisions so far), plus what the log taught it (swaps).
 * Recommendations cite the items they used. GT can edit or delete any item, or add one. Pure, except load/save.
 */
import { tighten } from "./review/short";

export type MemoryItem = {
  id: string;
  /** Two or three words for citations ("from: left ankle"). */
  label: string;
  text: string;
  kind: "body" | "rule" | "preference" | "history" | "yours";
  /** Seeded, learned from the log, or added by GT. */
  source: "seed" | "auto" | "you";
  date?: string;
  edited?: boolean;
};

export const SEED: MemoryItem[] = [
  { id: "ankle", label: "left ankle", kind: "body", source: "seed", text: "Left ankle: two sprains (early Sep and early Nov). Ankle primer first, every session." },
  { id: "knee", label: "knee control", kind: "body", source: "seed", text: "Right knee drifts in and the pelvis drops: step-ups and single-leg work are there to fix it." },
  { id: "no-list", label: "no list", kind: "preference", source: "seed", text: "Never: deadlifts or any RDL, Pallof press, ab wheel, cable crunch, face pulls." },
  { id: "bulgarian", label: "still learning", kind: "preference", source: "seed", text: "Bulgarian split squats: still learning. Light, 3 reps in reserve, stop if the front knee caves." },
  { id: "squat-heavy", label: "heavy slot", kind: "rule", source: "seed", text: "Back squat is the weekly heavy slot (3-5 reps at 80%+): heavy lifting plus plyos improves running economy." },
  { id: "legs-timing", label: "run timing", kind: "rule", source: "seed", text: "Legs go on hard run days, never in the 48 h before a long run with pace work. One upper session on an easy day." },
  { id: "cap", label: "progression cap", kind: "rule", source: "seed", text: "Loads go up by at most +5 kg (about 5%) a session; a big miss drops the next session about 5%." },
  { id: "length", label: "session length", kind: "preference", source: "seed", text: "Sessions are 45 minutes by default, sometimes 60. Short days drop arms and accessories first." },
  { id: "easy-weeks", label: "easy weeks", kind: "rule", source: "seed", text: "Easy run weeks get easy strength plus sauna, an ice bath or mobility." },
];

export type Stored = { edits: Record<string, string>; deleted: string[]; added: MemoryItem[] };
export const EMPTY: Stored = { edits: {}, deleted: [], added: [] };
export const KEY = "coach_memory_v3";

export function parseStored(raw: string | null | undefined): Stored {
  try { const s = raw ? JSON.parse(raw) as Partial<Stored> : {}; return { edits: s.edits ?? {}, deleted: s.deleted ?? [], added: s.added ?? [] }; } catch { return EMPTY; }
}

const mon = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Learned from the log: each swap Hevy shows against the plan. */
export function swapItems(swaps: { date: string; planned: string; done: string }[]): MemoryItem[] {
  return swaps.map((s) => ({ id: `swap:${s.date}`, label: `swap ${mon(s.date)}`, kind: "history" as const, source: "auto" as const, date: s.date, text: `Swapped ${s.planned.toLowerCase()} → ${s.done.toLowerCase()} on ${mon(s.date)}.` }));
}

/** Seeds, then what the log taught it, then GT's own; GT's edits and deletions on top. */
export function mergeMemory(auto: MemoryItem[], s: Stored): MemoryItem[] {
  return [...SEED, ...auto, ...s.added]
    .filter((m) => !s.deleted.includes(m.id))
    .map((m) => (s.edits[m.id] ? { ...m, text: s.edits[m.id], edited: true } : m));
}

export type Reason = { text: string; cites: string[] };

type Cand = { text: string; prio: number; cites: string[] };

/**
 * Pure: the session sheet's top 2-3 reasons, one line each, from everything the planner considered (run load and
 * the next 72 h, readiness, travel, last sessions, muscle balance, the progression cap and GT's preferences),
 * each citing the memory items it used. Items GT deleted are never cited.
 */
export function topReasons(why: string[], exercises: { name: string; rx?: string }[], memory: MemoryItem[], max = 3): Reason[] {
  const has = (id: string) => memory.some((m) => m.id === id);
  const label = (id: string) => memory.find((m) => m.id === id)?.label;
  const cands: Cand[] = [];
  for (const line of why) {
    const l = line.toLowerCase();
    let prio = 4; const cites: string[] = [];
    if (/pain|niggle|sore|hurt/.test(l)) prio = 0;
    else if (/tired|lighter session|recovery is off|hrv|resting hr|slept|sleep/.test(l)) prio = 1;
    else if (/travel|trip|flight|train/.test(l)) prio = 1;
    else if (/long run|hard run|run day|easy day|48 h|key run|tempo|interval|before (the|your|friday|saturday|sunday)/.test(l)) { prio = 2; cites.push("legs-timing"); }
    else if (/short this week|under target|over target|recovering|muscle|sets this week/.test(l)) prio = 3;
    else if (/ankle/.test(l)) { prio = 6; cites.push("ankle"); }
    else if (/from your strength plan|strength a|strength b|all-in-one/.test(l)) prio = 7;
    else if (/you put this session on this day/.test(l)) prio = 8;
    else if (/easy week|recovery week/.test(l)) { prio = 2; cites.push("easy-weeks"); }
    if (/swap/.test(l)) for (const m of memory) if (m.source === "auto" && l.includes(m.text.split(" → ")[1]?.split(" on ")[0] ?? "\u0000")) cites.push(m.id);
    cands.push({ text: tighten(line), prio, cites });
  }
  const capped = exercises.filter((e) => /the most for one session/.test(e.rx ?? "")).map((e) => e.name.replace(/\s*\(.*\)$/, ""));
  if (capped.length) cands.push({ text: `${capped.join(" and ")}: up by the most allowed in one session.`, prio: 3, cites: ["cap"] });
  const dropped = exercises.filter((e) => /\(-[\d.]+ kg\)/.test(e.rx ?? "")).map((e) => e.name.replace(/\s*\(.*\)$/, ""));
  if (dropped.length) cands.push({ text: `${dropped.join(" and ")}: down about 5% after a big miss last time.`, prio: 3, cites: ["cap"] });
  if (exercises.some((e) => /bulgarian/i.test(e.name))) cands.push({ text: "Bulgarian split squats stay light while you learn them.", prio: 5, cites: ["bulgarian"] });
  if (exercises.some((e) => /squat/i.test(e.name) && !/bulgarian|goblet|split/i.test(e.name))) cands.push({ text: "Back squat is this week's heavy lift: 3-5 hard reps, full brace.", prio: 5, cites: ["squat-heavy"] });
  const seen = new Set<string>();
  return cands
    .map((c, i) => ({ ...c, i }))
    .sort((a, b) => a.prio - b.prio || a.i - b.i)
    .filter((c) => (seen.has(c.text) ? false : (seen.add(c.text), true)))
    .slice(0, max)
    .map((c) => ({ text: c.text, cites: [...new Set(c.cites.filter(has).map((id) => label(id)!))] }));
}

/** "Done recently": the coach's one-line take on a swap Hevy shows against the plan. */
export function swapTake(judgement: string): string {
  return tighten(judgement.replace(/^Good swap\.\s*/, "Good swap: ").replace(/^Fine as a one-off, but a partial swap:\s*/, "Partial swap: "));
}

/** Pure: apply one change from the "What the coach knows" card. */
export type MemoryChange =
  | { action: "edit"; id: string; text: string }
  | { action: "delete"; id: string }
  | { action: "restore"; id: string }
  | { action: "add"; text: string; today: string };

export function applyChange(s: Stored, c: MemoryChange): Stored {
  switch (c.action) {
    case "edit": {
      const added = s.added.find((m) => m.id === c.id);
      if (added) return { ...s, added: s.added.map((m) => (m.id === c.id ? { ...m, text: c.text } : m)) };
      return { ...s, edits: { ...s.edits, [c.id]: c.text } };
    }
    case "delete":
      if (s.added.some((m) => m.id === c.id)) return { ...s, added: s.added.filter((m) => m.id !== c.id) };
      return { ...s, deleted: [...new Set([...s.deleted, c.id])] };
    case "restore": {
      const { [c.id]: _gone, ...edits } = s.edits;
      return { ...s, deleted: s.deleted.filter((x) => x !== c.id), edits };
    }
    case "add": {
      const n = s.added.length ? Math.max(...s.added.map((m) => Number(m.id.split(":")[1]) || 0)) + 1 : 1;
      const label = c.text.split(/\s+/).slice(0, 3).join(" ").replace(/[.,:;!?]$/, "").toLowerCase();
      return { ...s, added: [...s.added, { id: `you:${n}`, label, text: c.text, kind: "yours", source: "you", date: c.today }] };
    }
  }
}

/** Items GT deleted that can come back (seeds and what the log taught it; GT's own are gone for good). */
export function deletedItems(auto: MemoryItem[], s: Stored): MemoryItem[] {
  return [...SEED, ...auto].filter((m) => s.deleted.includes(m.id));
}
