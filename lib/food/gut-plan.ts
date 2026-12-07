/**
 * N6: gut training. Carb target per hour by plan week (40 → 60 → 80 → 90 g/h across the block), the products
 * GT can use (nut-free; label-check anything new for traces), and a plan for one long run.
 */
export function gutTarget(week: number): number {
  return week <= 5 ? 40 : week <= 9 ? 60 : week <= 14 ? 80 : 90;
}

export type GutProduct = { key: string; name: string; carbsG: number; water: "needs water" | "less water" | "drink"; note?: string };

/** Nut-free as listed by the makers; every new batch still gets a label check for "may contain nuts". */
export const GUT_PRODUCTS: GutProduct[] = [
  { key: "beta-fuel", name: "SiS Beta Fuel gel", carbsG: 40, water: "less water", note: "2:1 glucose-fructose" },
  { key: "pf30", name: "Precision PF 30 gel", carbsG: 30, water: "needs water" },
  { key: "sis-isotonic", name: "SiS GO Isotonic gel", carbsG: 22, water: "less water", note: "isotonic: no water needed" },
  { key: "drink", name: "Sports drink (500 ml)", carbsG: 30, water: "drink" },
  { key: "other", name: "Something else", carbsG: 25, water: "needs water" },
];
export const productByKey = (k: string | null | undefined) => GUT_PRODUCTS.find((p) => p.key === k) ?? null;

/** A long run's fuel plan: total grams, how many of the chosen product, and when. Only for runs over ~90 minutes. */
export function fuelPlan(minutes: number, week: number, product: GutProduct = GUT_PRODUCTS[0]) {
  if (minutes < 90) return null;
  const gph = gutTarget(week);
  // First dose at ~20 min, then evenly until ~15 min from the end.
  const totalG = Math.round((gph * (minutes - 15)) / 60);
  const count = Math.max(1, Math.round(totalG / product.carbsG));
  const span = Math.max(minutes - 35, 20);
  const times = Array.from({ length: count }, (_, i) => Math.round(20 + (count === 1 ? 0 : (span * i) / (count - 1))));
  return { gph, totalG, product, count, times };
}

/** The products table: average gut score per product from run check-ins. */
export function productScores(rows: { product: string | null; gut: number | null; date: string }[]) {
  const by = new Map<string, { n: number; sum: number; last: string }>();
  for (const r of rows) {
    if (!r.product || r.gut == null) continue;
    const x = by.get(r.product) ?? { n: 0, sum: 0, last: r.date };
    x.n++; x.sum += r.gut; if (r.date > x.last) x.last = r.date;
    by.set(r.product, x);
  }
  return [...by.entries()].map(([k, x]) => ({ key: k, name: productByKey(k)?.name ?? k, runs: x.n, avgGut: Math.round((x.sum / x.n) * 10) / 10, last: x.last }))
    .sort((a, b) => b.avgGut - a.avgGut || b.runs - a.runs);
}
