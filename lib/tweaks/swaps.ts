/** v3 step 5: Swap in the gym (machine busy). Options from the substitution table, each with a one-line "what it trains / what you lose". */
import { findPlanExercise } from "@/lib/coach/substitutions";

export type SwapOption = { name: string; good: boolean; line: string };

export function swapOptions(exercise: string): SwapOption[] {
  const p = findPlanExercise(exercise);
  if (!p) return [];
  const purpose = p.purpose.split(".")[0];
  return [
    ...p.good.map((g) => ({ name: g.name, good: true, line: g.note ? `Keeps the point: ${g.note}.` : `Keeps the point: ${purpose}.` })),
    ...p.partial.map((x) => ({ name: x.name, good: false, line: `You lose ${x.misses}.` })),
  ];
}
