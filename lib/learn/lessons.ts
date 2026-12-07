/**
 * Learn curriculum (Phase 4). Written at build time from /knowledge and current evidence; no AI at runtime.
 * Each lesson is a 60-second card (≤120 words once filled) with slots for GT's numbers, and one recall question
 * asked as chips the next morning. Triggers say when a lesson is worth reading; weeks say which part of the block.
 */

export type Trigger = "before:long_run" | "after:easy_run" | "after:long_run" | "night_before:quality" | "race_week" | "recovery_week" | "any";

export type Lesson = {
  id: string;
  topic: string;
  /** Plan weeks the lesson belongs to (inclusive). */
  weeks: [number, number];
  trigger: Trigger;
  title: string;
  /** The card: paragraphs with {slot} placeholders filled from LessonSlots. */
  body: string[];
  recall: { q: string; options: string[]; answer: number };
};

/** Values the cards quote. They come from the metrics service and settings, never typed into the text. */
export type LessonSlots = {
  easyCeil: number; lthr: number; mpPace: string; goal: string; gutTarget: number; caffeineMg: number;
  sleepH: number; weightKg: number; carbLoad: string;
};

export const BLOCKS = [
  { name: "Easy running and the backpack", weeks: [6, 9] },
  { name: "VO2 max, threshold and even pacing", weeks: [6, 12] },
  { name: "Gut training", weeks: [8, 14] },
  { name: "Cascais race execution", weeks: [12, 15] },
  { name: "Marathon pace and the big long runs", weeks: [15, 22] },
  { name: "Taper, carb loading and race pacing", weeks: [20, 26] },
  { name: "Recovery weeks", weeks: [1, 26] },
] as const;

export const LESSONS: Lesson[] = [
  // Weeks 6–9: easy running, HR drift and the backpack effect.
  {
    id: "easy-why", topic: "Easy running", weeks: [6, 9], trigger: "after:easy_run",
    title: "Why easy has to be easy",
    body: [
      "About 80% of your running is easy, and that's where most of the marathon is built: more capillaries, more mitochondria, and tendons that tolerate the miles.",
      "Easy means under about {easyCeil} bpm, or a pace you could chat at. Running easy days harder adds fatigue without adding much fitness, and it blunts the quality sessions that do.",
      "Rule of thumb: if you're unsure, go slower.",
    ],
    recall: { q: "Where is the top of your easy running?", options: ["About 135 bpm", "About {easyCeil} bpm", "About {lthr} bpm"], answer: 1 },
  },
  {
    id: "easy-backpack", topic: "Easy running", weeks: [6, 9], trigger: "after:easy_run",
    title: "The backpack effect",
    body: [
      "A loaded backpack makes you lift more weight with every stride, so heart rate runs 5-10 bpm higher at the same pace, more on uphill commutes.",
      "That's why I judge your commute runs by pace and effort (RPE 3-4 out of 10), not by heart-rate zones. Do your proper zone 2 work on runs without the bag.",
      "The app spots commutes on its own (weekday easy runs from home towards the office); if it gets one wrong, tap the backpack tag in the run review.",
    ],
    recall: { q: "How should you judge a backpack commute run?", options: ["By heart-rate zone", "By pace and effort", "By Garmin training effect"], answer: 1 },
  },
  {
    id: "easy-drift", topic: "Easy running", weeks: [6, 9], trigger: "after:long_run",
    title: "Heart-rate drift",
    body: [
      "Over a long steady run, heart rate creeps up at the same pace. That's cardiac drift: you get warmer, lose fluid and the heart pumps a little less blood per beat.",
      "Under 5% drift from the first half to the second means your aerobic base held. Over 5% usually means the pace was a bit ambitious, or heat, sleep or fuel were off.",
      "As the base grows, the same long run drifts less. It's one of the clearest signs of progress.",
    ],
    recall: { q: "Above what drift is a long run worth a closer look?", options: ["1%", "5%", "15%"], answer: 1 },
  },
  // Weeks 6–12: VO2 max, threshold and even pacing.
  {
    id: "quality-vo2", topic: "VO2 max and threshold", weeks: [6, 12], trigger: "night_before:quality",
    title: "What the hard sessions do",
    body: [
      "Interval sessions (800s, 1 km reps) push your VO2 max, the ceiling. Tempo and threshold runs raise how close to that ceiling you can hold for an hour, near {lthr} bpm.",
      "The marathon is run below threshold, but a higher threshold makes {mpPace}/km feel controlled instead of hard.",
      "Hit the target pace, not faster: extra speed costs recovery and adds nothing.",
    ],
    recall: { q: "Running reps quicker than target…", options: ["Adds extra fitness", "Costs recovery without adding fitness", "Makes no difference"], answer: 1 },
  },
  {
    id: "quality-even", topic: "Even pacing", weeks: [6, 12], trigger: "night_before:quality",
    title: "Even reps are the skill",
    body: [
      "The best interval sessions look boring: every rep within a few seconds of the others, the last as quick as the first.",
      "Start rep one at target, not quicker. A fast first rep borrows from the last ones, and that's the same mistake as going out too fast in a race.",
      "I check the spread of your rep splits after every session. Under 5 s/km is excellent.",
    ],
    recall: { q: "Where should the first rep be?", options: ["A bit quicker than target", "On target", "A bit slower than target"], answer: 1 },
  },
  {
    id: "quality-caffeine", topic: "Caffeine", weeks: [6, 14], trigger: "night_before:quality",
    title: "Caffeine as a tool",
    body: [
      "About 3 mg per kg (around {caffeineMg} mg, one strong coffee) 45-60 minutes before a hard session improves performance by a few percent.",
      "It works best when it isn't a daily habit, which is one more reason to cut the other coffees down.",
      "Caffeine lasts: keep it at least 8 hours before bedtime, so in practice none after about 2 pm.",
    ],
    recall: { q: "When does pre-session caffeine work best?", options: ["Right before the start", "45-60 min before", "The night before"], answer: 1 },
  },
  // Weeks 8–14: gut training 40 → 90 g/h.
  {
    id: "gut-why", topic: "Gut training", weeks: [8, 14], trigger: "before:long_run",
    title: "Training your gut",
    body: [
      "Your gut can be trained like a muscle. Taking carbs regularly on long runs increases how much it can absorb and cuts the risk of stomach trouble on race day.",
      "We build from 40 to 90 g an hour over the block. Today's target is about {gutTarget} g/h: start at 20-25 minutes, then every 20-25 minutes after.",
      "Only nut-free products, and label-check anything new for traces. Note how your stomach felt in the run's comments.",
    ],
    recall: { q: "When should you take the first gel on a long run?", options: ["Only when you feel tired", "At about 20-25 minutes", "In the last 5 km"], answer: 1 },
  },
  {
    id: "gut-mix", topic: "Gut training", weeks: [10, 14], trigger: "before:long_run",
    title: "Why 90 g needs two sugars",
    body: [
      "Glucose is absorbed through one transporter that tops out at about 60 g an hour. Fructose uses a different one.",
      "So past 60 g/h you need a glucose-fructose mix (most modern gels use about 2:1 or 1:0.8). That's how elite marathoners take in 90 g/h or more without stomach trouble.",
      "Pick your race gel by mid-February, and practise with it on every big long run after that.",
    ],
    recall: { q: "Above about 60 g/h, what makes more carbs absorbable?", options: ["More water", "A glucose-fructose mix", "Taking gels earlier"], answer: 1 },
  },
  // Weeks 12–14: Cascais race execution.
  {
    id: "cascais-plan", topic: "Race execution", weeks: [12, 15], trigger: "race_week",
    title: "Running Cascais well",
    body: [
      "Cascais is your checkpoint for London. The plan: the first 5 km at target, not faster; settle 5-15 km; race the last 6 km.",
      "Use race kit, race shoes, race breakfast and the race gel, a dress rehearsal for April. A gel at about 30 and 60 minutes.",
      "The result recalibrates your marathon pace, so run it evenly rather than heroically.",
    ],
    recall: { q: "How should the first 5 km of Cascais go?", options: ["Quicker, to bank time", "At target pace", "Well under target"], answer: 1 },
  },
  // Weeks 15–22: marathon-pace blocks and 32 km+ long runs.
  {
    id: "mp-blocks", topic: "Marathon pace", weeks: [15, 22], trigger: "before:long_run",
    title: "Marathon-pace blocks",
    body: [
      "The race-practice long runs put {mpPace}/km into tired legs. That's the specific fitness for the last 10 km of London.",
      "Run the MP blocks at target: slightly slow is fine, slightly fast is not. Take the gel on schedule even when you feel good.",
      "Afterwards, a carb + protein meal within an hour and a calm evening: these are the hardest sessions of the block.",
    ],
    recall: { q: "In a marathon-pace block, which is the better miss?", options: ["Slightly fast", "Slightly slow", "Either is fine"], answer: 1 },
  },
  {
    id: "long-32", topic: "Long runs", weeks: [17, 22], trigger: "after:long_run",
    title: "Why the 32 km+ runs matter",
    body: [
      "Runs past 30 km teach your body to use fat while carbs run low, and toughen muscles and tendons for the last hour of the race.",
      "They also cost the most recovery. The two days after are easy whatever the watch says, and sleep matters more than any session.",
      "One of them, the 38 km on 27 Mar, is the full dress rehearsal.",
    ],
    recall: { q: "What should the two days after a 32 km+ run be?", options: ["A quality session", "Easy", "Rest only"], answer: 1 },
  },
  // Weeks 20–26: taper, carb loading and race pacing.
  {
    id: "taper", topic: "Taper", weeks: [23, 26], trigger: "any",
    title: "The taper",
    body: [
      "In the last 2-3 weeks volume drops by about 40-60% while some speed stays. Fitness doesn't fade in 3 weeks; fatigue does.",
      "Feeling flat, restless or heavy in a taper is normal. Don't add extra runs to 'test' your fitness.",
      "Keep protein the same, sleep {sleepH} h or more, and trust the plan.",
    ],
    recall: { q: "What drops in a taper?", options: ["Volume, with some speed kept", "Everything, to rest fully", "Speed, with volume kept"], answer: 0 },
  },
  {
    id: "carb-load", topic: "Carb loading", weeks: [25, 26], trigger: "race_week",
    title: "Carb loading for London",
    body: [
      "For 36-48 hours before the race, eat {carbLoad} g of carbs a day (8-10 g/kg). That fills the muscle glycogen the last 10 km runs on.",
      "Mostly simple, low-fibre carbs: rice, white bread, pasta, bagels, juice, sweets. Less fibre and fat than usual.",
      "Expect to weigh 1-2 kg more: that's stored glycogen and water, and it's exactly what you want.",
    ],
    recall: { q: "How much carb a day in the carb load?", options: ["4-5 g/kg", "8-10 g/kg", "15 g/kg"], answer: 1 },
  },
  {
    id: "race-pacing", topic: "Race pacing", weeks: [24, 26], trigger: "race_week",
    title: "Pacing London",
    body: [
      "Even or slightly negative splits win marathons. Every 10 s/km too fast in the first half costs more than that in the second.",
      "For {goal}: about {mpPace}/km from the start, a little slower on the first mile if it's crowded. Hold back until 30 km, then race.",
      "Gels every 20-25 minutes from the start, water at the stations.",
    ],
    recall: { q: "What usually wins a marathon?", options: ["A fast first half", "Even or slightly negative splits", "A fast last 5 km only"], answer: 1 },
  },
  // Recovery weeks.
  {
    id: "recovery-week", topic: "Recovery", weeks: [1, 26], trigger: "recovery_week",
    title: "What a recovery week is for",
    body: [
      "Fitness is built during recovery, not during training. A lighter week lets the adaptations from the last block settle in.",
      "Watch sleep, HRV and resting heart rate come back to baseline. Skiing and walking count, but there are no targets.",
      "Protein stays the same (4 servings a day) because repair is still going on. Carbs drop with the training.",
    ],
    recall: { q: "During a recovery week, protein…", options: ["Drops with training", "Stays the same", "Doubles"], answer: 1 },
  },
];

/** Fill a lesson's slots. Unknown slots stay visible as "?" so a gap is obvious in tests. */
export function fill(text: string, s: LessonSlots): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => (k in s ? String(s[k as keyof LessonSlots]) : "?"));
}

export function render(l: Lesson, s: LessonSlots) {
  return {
    id: l.id, topic: l.topic, title: l.title, body: l.body.map((p) => fill(p, s)),
    recall: { q: fill(l.recall.q, s), options: l.recall.options.map((o) => fill(o, s)), answer: l.recall.answer },
  };
}
export type RenderedLesson = ReturnType<typeof render>;

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id) ?? null;
