/**
 * v3 step 5: tweak anything. Pure: run tweaks as an overlay on Runna's plan (no Runna API, so GT changes Runna by
 * hand and ticks "Done in Runna"), the rule check GT sees before confirming, and the Runna instruction.
 *
 * A run tweak matches its run by the date and title it had when GT tweaked it. Once GT makes the same change in
 * Runna and the calendar syncs, that run no longer exists under the old date/title, so the overlay stops applying.
 */

export type RunRef = { date: string; title: string };
export type RunTweak =
  | { kind: "run-move"; run: RunRef; to: string }
  | { kind: "run-shorten"; run: RunRef; km: number }
  | { kind: "run-easy"; run: RunRef }
  | { kind: "run-skip"; run: RunRef };
export type PlanRun = { date: string; title: string; kind: string; km: number | null };

const HARD = ["tempo", "intervals", "threshold", "race", "long"];
const QUALITY = ["tempo", "intervals", "threshold", "race"];
export const isHard = (kind: string) => HARD.includes(kind);
const add = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monday = (d: string) => add(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
export const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
/** "W7 Tue Intervals - 800m Repeats" → "800m Repeats". */
export const runName = (t: string) => {
  const parts = t.split(" - ").map((x) => x.trim());
  const last = parts.pop()!;
  // "W7 Sat Long Run - 25km" → "Long Run 25km": a bare distance needs the session type in front of it.
  return parts.length && /^\d+(\.\d+)?\s?km$/i.test(last) ? `${parts.pop()!.replace(/^W\d+\s+\w{3}\s+/, "")} ${last}` : last;
};
const km1 = (n: number) => Math.round(n * 10) / 10;

type Row = { date: string; title: string; kind: string };
type Opts<T> = { km?: (r: T) => number | null; setKm?: (r: T, km: number) => T; easy?: (r: T) => T };

/**
 * The plan with GT's run tweaks on top, oldest tweak first (so a move then a shorten chain).
 * `opts` tells it how to read and write distance on this row shape, and how to turn a row into an easy run.
 */
export function applyRunTweaks<T extends Row>(rows: T[], tweaks: RunTweak[], opts: Opts<T> = {}): (T & { tweak?: string })[] {
  let out: (T & { tweak?: string })[] = rows.map((r) => ({ ...r }));
  for (const t of tweaks) {
    const i = out.findIndex((r) => r.date === t.run.date && r.title === t.run.title && !["stretch", "strength"].includes(r.kind));
    if (i < 0) continue;
    const r = out[i];
    if (t.kind === "run-skip") { out = out.filter((_, j) => j !== i); continue; }
    if (t.kind === "run-move") out[i] = { ...r, date: t.to, tweak: `Moved from ${dayName(t.run.date)}` };
    if (t.kind === "run-shorten") out[i] = { ...(opts.setKm ? opts.setKm(r, t.km) : r), tweak: `Shortened to ${km1(t.km)} km` };
    if (t.kind === "run-easy") {
      const km = opts.km?.(r) ?? null;
      out[i] = { ...(opts.easy ? opts.easy(r) : r), kind: "easy", title: `Easy run${km ? ` ${km1(km)} km` : ""} (was ${runName(r.title)})`, tweak: `Swapped to easy (was ${runName(r.title)})` };
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const kmOf = (r: PlanRun) => r.km;
const setKm = (r: PlanRun, km: number) => ({ ...r, km });

export type Check = { warnings: string[]; lines: string[]; runna: string; title: string };

/**
 * The rule check and consequence preview for one run tweak, on the runs around it (at least that week and the
 * days either side). Warnings never block: GT confirms with them in view.
 */
export function checkRunTweak(runs: PlanRun[], t: RunTweak, today: string): Check {
  const before = runs.filter((r) => !["stretch", "strength"].includes(r.kind));
  const after = applyRunTweaks(before, [t], { km: kmOf, setKm });
  const run = before.find((r) => r.date === t.run.date && r.title === t.run.title);
  const name = runName(t.run.title);
  const warnings: string[] = [];
  const lines: string[] = [];
  const target = t.kind === "run-move" ? t.to : t.run.date;
  if (!run) return { warnings: ["That run isn't in the plan any more (it may have changed in Runna)."], lines: [], runna: "", title: name };

  if (t.kind === "run-move") {
    if (t.to < today) warnings.push("That day has passed.");
    lines.push(`${name} moves from ${dayName(t.run.date)} to ${dayName(t.to)}.`);
    const same = after.filter((r) => r.date === t.to && r !== after.find((x) => x.title === t.run.title && x.date === t.to));
    if (same.length) warnings.push(`${dayName(t.to)} already has ${runName(same[0].title)}: two runs that day.`);
  }
  if (t.kind === "run-shorten") {
    lines.push(`${name}: ${km1(run.km ?? 0)} → ${km1(t.km)} km.`);
    if (run.kind === "long" && run.km && t.km < run.km * 0.75) warnings.push("The long run is the week's key endurance session: cutting more than a quarter loses most of its point. Shorter and easy beats skipping.");
    if (QUALITY.includes(run.kind)) lines.push("Keep the reps; trim the warm-up and cool-down first.");
  }
  if (t.kind === "run-easy") {
    lines.push(`${name} becomes an easy run${run.km ? ` of ${km1(run.km)} km` : ""}.`);
    if (QUALITY.includes(run.kind) || run.kind === "long") lines.push("Don't add the session back later in the week: the plan moves on.");
  }
  if (t.kind === "run-skip") {
    lines.push(`${name} on ${dayName(t.run.date)} is skipped.`);
    if (isHard(run.kind)) lines.push("Don't squeeze it in later in the week: the next key session comes first.");
  }

  // Hard days back to back, and a quality session within 48 h before the long run, around the changed day.
  const hard = after.filter((r) => isHard(r.kind));
  for (const r of hard) {
    if (Math.abs(Date.parse(r.date) - Date.parse(target)) > 2 * 864e5) continue;
    const next = hard.find((x) => x.date === add(r.date, 1));
    const wasBefore = before.some((b) => b.date === r.date && isHard(b.kind)) && before.some((b) => b.date === add(r.date, 1) && isHard(b.kind));
    if (next && !wasBefore) warnings.push(`${runName(r.title)} (${dayName(r.date)}) and ${runName(next.title)} (${dayName(next.date)}) back to back: hard days need an easy day between them.`);
  }
  const long = after.find((r) => r.kind === "long" && r.date > target && r.date <= add(target, 2));
  const movedQ = after.find((r) => r.date === target && QUALITY.includes(r.kind));
  if (long && movedQ && t.kind === "run-move" && long.date === add(target, 1)) warnings.push(`${runName(movedQ.title)} lands the day before ${runName(long.title)}: the long run needs 48 h after a hard session.`);

  // Rest days and the week's volume.
  const mon = monday(target);
  const week = (rs: PlanRun[]) => rs.filter((r) => r.date >= mon && r.date <= add(mon, 6));
  // A rest day: moving a run onto the day after the long run takes away its recovery day.
  const movedTo = t.kind === "run-move" ? t.to : null;
  if (movedTo && before.some((r) => r.kind === "long" && add(r.date, 1) === movedTo) && !before.some((x) => x.date === movedTo)) warnings.push(`${dayName(movedTo)} is the rest day after the long run: the legs recover on it.`);
  const kmB = week(before).reduce((s, r) => s + (r.km ?? 0), 0), kmA = week(after).reduce((s, r) => s + (r.km ?? 0), 0);
  if (Math.round(kmB) !== Math.round(kmA)) lines.push(`This week: ${Math.round(kmB)} → ${Math.round(kmA)} km.`);
  if (t.kind === "run-move" && monday(t.run.date) !== mon) warnings.push("It moves into another week: Runna's weeks stay as written, so check that week's load.");

  const title = t.kind === "run-move" ? `${name}: ${dayName(t.run.date)} → ${dayName(t.to)}` : t.kind === "run-shorten" ? `${name}: shortened to ${km1(t.km)} km`
    : t.kind === "run-easy" ? `${name} → easy run` : `${name}: skipped`;
  return { warnings, lines, runna: runnaLine(t, run), title };
}

/** Exactly what to change in Runna (there is no Runna API). */
export function runnaLine(t: RunTweak, run: PlanRun | undefined): string {
  const name = `"${runName(t.run.title)}"`;
  if (t.kind === "run-move") return `In Runna: open ${name} on ${dayName(t.run.date)} → ⋯ → Move, and pick ${dayName(t.to)}.`;
  if (t.kind === "run-shorten") return `In Runna: edit ${name} to ${km1(t.km)} km (or stop the run at ${km1(t.km)} km and leave Runna as is).`;
  if (t.kind === "run-easy") return `In Runna: swap ${name} for an easy run${run?.km ? ` of ${km1(run.km)} km` : ""} (or run it easy and leave Runna as is).`;
  return `In Runna: open ${name} and mark it skipped.`;
}

/** Undo is offered for 24 hours. */
export const UNDO_MS = 24 * 3600_000;
export const canUndo = (createdAt: Date | string, now = Date.now()) => now - new Date(createdAt).getTime() < UNDO_MS;

/** Pure: a short line for each strength session that moved or changed when the runs changed. */
export function strengthDiff(before: { date: string; title: string | null }[], after: { date: string; title: string | null }[]): string[] {
  const b = before.filter((d) => d.title), a = after.filter((d) => d.title);
  const out: string[] = [];
  for (const x of b) {
    const same = a.find((y) => y.date === x.date);
    if (same?.title === x.title) continue;
    const moved = a.find((y) => y.title === x.title && !b.some((z) => z.date === y.date && z.title === y.title));
    if (moved) out.push(`Strength: ${x.title} moves from ${dayName(x.date)} to ${dayName(moved.date)}.`);
    else if (same) out.push(`Strength: ${dayName(x.date)} becomes ${same.title} (was ${x.title}).`);
    else out.push(`Strength: ${x.title} on ${dayName(x.date)} comes out of the plan.`);
  }
  for (const y of a) if (!b.some((x) => x.date === y.date) && !b.some((x) => x.title === y.title)) out.push(`Strength: ${y.title} added on ${dayName(y.date)}.`);
  return out;
}
