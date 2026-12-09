import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { ActionButton, PushToggle } from "@/components/actions";
import { lastSync } from "@/lib/garmin";
import { hasRefreshToken, signInExpiredAt } from "@/lib/google";
import { aiEnabled } from "@/lib/ai/flag";
import { monthCost } from "@/lib/ai/llm";
import { getSetting } from "@/lib/settings";
import { calendarStatus } from "@/lib/strength-calendar";
import { HevyNames } from "@/components/hevy-names";
import { hevyKey, hevyOverrides, hevyTemplates } from "@/lib/hevy/api";
import { hevyNames, partsOf, warmupExercise } from "@/lib/hevy/names";
import { getStrengthPlan } from "@/lib/strength-plan";
import { defaultSession, toExercise } from "@/lib/strength-templates";
import { LoopSettingsForm } from "@/components/loop-settings";
import { HiddenFeatures } from "@/components/hidden-features";
import { TweakHistory } from "@/components/tweaks";
import { tweakHistory } from "@/lib/tweaks/load";
import { BriefingSwitch } from "@/components/briefing-switch";
import { briefingPushOn, pushesOn } from "@/lib/notify-run";
import { clock } from "@/lib/metrics/defs";
import { FEATURES, getFeatures } from "@/lib/features";
import { loopSettings, shoes } from "@/lib/loops/load";
import { getMetrics } from "@/lib/metrics";
import { addDays, londonDate, planWeek } from "@/lib/dates";
import { RUNNA_RECOVERY_WEEKS } from "@/lib/loops/recovery-week";

export const dynamic = "force-dynamic";

const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";

export default async function Settings() {
  const today = londonDate();
  const monday = addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
  const mondays = Array.from({ length: 10 }, (_, i) => addDays(monday, 7 * i));
  const [loops, shoeList, metrics, features] = await Promise.all([loopSettings(), shoes(today).catch(() => []), getMetrics(today).catch(() => null), getFeatures()]);
  const [briefOn, pushedToday] = await Promise.all([briefingPushOn(), pushesOn(today)]);
  const [cost, google, calSynced, garmin, jobs, strengthCal, hevySynced, overrides, templates, plan] = await Promise.all([
    monthCost(),
    hasRefreshToken().then(async (has) => has && !(await signInExpiredAt())),
    getSetting("calendar_synced_at"),
    lastSync().catch(() => ({ lastSyncUtc: null, lastError: "Garmin tables not found in the database" })),
    db().select().from(schema.jobRuns).orderBy(desc(schema.jobRuns.createdAt)).limit(5),
    calendarStatus(),
    getSetting("hevy_last_sync"),
    hevyOverrides().catch(() => ({} as Record<string, string>)),
    hevyTemplates().catch(() => []),
    getStrengthPlan().catch(() => null),
  ]);
  // Every exercise in the plan (the three sessions and the home ones), once, with its Hevy name.
  const planRows = (["lower", "upper", "full"] as const).flatMap((t) => defaultSession(t).items.map((i) => toExercise(i, [])));
  const loggedNames = Object.values(plan?.hevy ?? {}).filter((h) => h.source === "logged").map((h) => h.name);
  const names = { ...hevyNames(planRows, overrides, loggedNames), ...(plan?.hevy ?? {}) };
  const parts = [...new Set(planRows.flatMap((e) => { const w = warmupExercise(e.name, e.target); return w ? [w] : /warm-?up/i.test(e.name) ? [] : partsOf(e.name); })
    .concat(Object.keys(plan?.hevy ?? {}).filter((k) => !/warm-?up/i.test(k))))];
  return (
    <div className="space-y-3 pb-6">
      <h1 className="large-title">Settings</h1>

      <section className="card space-y-2">
        <h2 className="font-semibold">Notifications</h2>
        <PushToggle />
        <BriefingSwitch initial={briefOn} wake={metrics?.wake.weekdayMin != null ? clock(metrics.wake.weekdayMin) : null} />
        <p className="muted text-xs">Besides the briefing, Claudio only pushes when you need to choose (a readiness swap, a clash, a niggle, race week): at most one a day, unless it&apos;s about pain or a race.</p>
        {pushedToday.length > 0 && <p className="muted text-xs">Today: {pushedToday.map((p) => `${p.kind === "briefing" ? "briefing" : p.title} at ${p.createdAt.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}`).join(" · ")}</p>}
        <ActionButton url="/api/briefing" label="Send today's briefing now" done="Sent" />
      </section>

      <section className="card space-y-1">
        <h2 className="font-semibold">Claude cost this month</h2>
        {!aiEnabled() && <p className="muted text-sm">Claude is off, so this costs nothing. The briefing is written from your numbers by fixed rules.</p>}
        <p className="text-2xl font-semibold">${cost.total.toFixed(2)} <span className="muted text-sm font-normal">on track for ${cost.projected.toFixed(2)}</span></p>
        {cost.byPurpose.map((p) => <p key={p.purpose} className="muted text-sm">{p.purpose}: ${p.usd.toFixed(3)} · {p.calls} calls</p>)}
        <p className="muted text-xs">Sonnet 5.5 for chat ($2 / $10 per million tokens in / out), Haiku 5.5 for background jobs ($0.10 / $0.50).</p>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Data</h2>
        <p className="text-sm">Garmin: last sync {when(garmin.lastSyncUtc)}{garmin.lastError ? <span className="text-bad"> · {garmin.lastError}</span> : null}</p>
        <p className="text-sm">Google Calendar: {google ? `connected, synced ${when(calSynced)}` : <a className="text-accent font-medium" href="/api/auth/login">sign-in expired or missing: Reconnect Google ›</a>}</p>
        <ActionButton url="/api/calendar/sync" label="Sync calendars now" done="Synced" />
        <p id="strength-calendar" className="scroll-mt-6 text-sm">Strength sessions on Google Calendar: {!strengthCal.allowed
          ? <a className="text-accent" href="/api/auth/login">not allowed yet: sign in again and tick &quot;see, edit, create and delete events&quot;</a>
          : strengthCal.last ? (strengthCal.last.ok ? `last updated ${when(strengthCal.last.at)}` : <span className="text-bad">failed {when(strengthCal.last.at)}: {strengthCal.last.message}</span>) : "not run yet"}</p>
        {strengthCal.allowed && <ActionButton url="/api/strength-calendar/sync" label="Put my strength plan on Google Calendar now" done="Done" />}
        <ActionButton url="/api/knowledge/reload" label="Reload knowledge docs" done="Loaded" />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Daily rhythm</h2>
        <LoopSettingsForm s={loops} mondays={mondays} runnaRecovery={mondays.filter((m) => RUNNA_RECOVERY_WEEKS.includes(planWeek(m)))}
          derived={{ weekdayWake: metrics?.wake.weekdayMin ?? null, weekendWake: metrics?.wake.weekendMin ?? null, bedtime: metrics?.wake.bedtimeMin ?? null }}
          shoeKm={shoeList.map((x) => ({ name: x.shoe.name, km: x.km, note: x.note }))} showMealChecks={features.mealChecks} />
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Hevy</h2>
        <p className="text-sm">{hevyKey() ? `Connected to the Hevy API (read only), last read ${when(hevySynced)}.` : "Reading your Hevy sets from Garmin (via hevy2garmin). Add HEVY_API_KEY in Vercel to read Hevy directly."}</p>
        {hevyKey() && <ActionButton url="/api/hevy/sync" label="Sync Hevy now" done="Synced" />}
        <details className="group">
          <summary className="text-accent cursor-pointer list-none text-sm font-medium">Hevy names for your plan ›</summary>
          <p className="muted mt-2 text-xs">The app shows each exercise under its Hevy name. If one doesn&apos;t match what you pick in Hevy, change it here. Clear a box to go back to the default.</p>
          <HevyNames rows={parts.map((p) => ({ plan: p, hevy: names[p] ?? { name: p, source: "plan" as const } }))} templates={templates.map((t) => ({ id: t.id, title: t.title }))} />
        </details>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Tweak history</h2>
        <p className="muted text-xs">Every change you made to the plan. Undo works for 24 hours.</p>
        <TweakHistory tweaks={await tweakHistory().catch(() => [])} />
      </section>
      <section className="card space-y-2">
        <h2 className="font-semibold">Hidden features</h2>
        <p className="muted text-xs">Claudio v3 asks you almost nothing. These v2 features are switched off, not deleted: turn one on to bring it back.</p>
        <HiddenFeatures items={FEATURES.map((f) => ({ key: f.key, label: f.label, where: f.where }))} initial={features} />
      </section>

      {jobs.length > 0 && (
        <section className="card space-y-1">
          <h2 className="font-semibold">Recent jobs</h2>
          {jobs.map((j) => <p key={j.id} className="muted text-xs">{when(j.createdAt.toISOString())} · {j.job} · {j.ok ? "ok" : `failed: ${j.detail}`}</p>)}
        </section>
      )}

      <form action="/api/auth/logout" method="post">
        <button className="muted text-sm">Sign out</button>
      </form>
    </div>
  );
}
