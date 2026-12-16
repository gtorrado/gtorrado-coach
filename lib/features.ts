/**
 * v3 feature switches. Every v2 feature that v3 takes away is switched off here, not deleted, so GT can bring
 * any of them back from Settings → Hidden features. Stored as one JSON object in the settings table.
 */
import { getSetting, setSetting } from "./settings";

export const FEATURES = [
  { key: "runCheckIn", label: "Run check-in", where: "Today and Running, after every run (effort, legs, fuel, shoe, backpack, niggle)" },
  { key: "strengthCheckIn", label: "Strength check-in", where: "Strength, after every gym session (effort, feel, pain, finished, notes)" },
  { key: "mealChecks", label: "Meal checks", where: "Today: \"as planned?\" after meals, the evening recap and the adherence score" },
  { key: "weighIn", label: "Weigh-in prompt", where: "Today, when your weight is a few days old" },
  { key: "recall", label: "Recall questions", where: "Today, the morning after a lesson" },
  { key: "todayLesson", label: "Lesson of the day on Today", where: "Today (lessons stay in Learn)" },
  { key: "redsQuiz", label: "Monthly under-fuelling questions", where: "Today, every 28 days" },
  { key: "drinks", label: "Coffee and drinks logging", where: "Today" },
  { key: "story", label: "Weekly story card", where: "Today, on Sundays" },
  { key: "foodExtras", label: "Food tab extras", where: "Fuel: day carb targets, meal plan and logging, the shopping list, coffee and drinks, the fuelling check" },
  { key: "changesCard", label: "What changed card", where: "Today: your recent plan changes with Undo (the full list, with Undo, stays in Settings → Tweak history)" },
  { key: "shoeHeadsUps", label: "Shoe heads-ups", where: "Today: order a new pair, retire, first run in a new pair, race shoes (the Shoes card on Running keeps all of it)" },
  { key: "windDown", label: "Wind-down and bedtime lines", where: "Today, in the evening" },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];
export type Features = Record<FeatureKey, boolean>;

const KEY = "features_v3";
/** v3 default: every listed feature hidden. */
export const DEFAULT_FEATURES = Object.fromEntries(FEATURES.map((f) => [f.key, false])) as Features;

export function parseFeatures(raw: string | null): Features {
  let saved: Record<string, unknown> = {};
  try { saved = raw ? JSON.parse(raw) : {}; } catch { saved = {}; }
  return Object.fromEntries(FEATURES.map((f) => [f.key, saved[f.key] === true])) as Features;
}

export async function getFeatures(): Promise<Features> {
  return parseFeatures(await getSetting(KEY).catch(() => null));
}

export async function setFeature(key: FeatureKey, on: boolean): Promise<Features> {
  const next = { ...(await getFeatures()), [key]: on };
  await setSetting(KEY, JSON.stringify(next));
  return next;
}

export const isFeatureKey = (k: string): k is FeatureKey => FEATURES.some((f) => f.key === k);
