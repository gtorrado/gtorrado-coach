/**
 * What the coach knows about GT as a runner (1 Dec 2026), from Garmin history and GT's Strava best efforts.
 * Garmin's own heart-rate zones are set from max HR (zone 3 starts at ~138), which mislabels GT's easy running,
 * so the coach judges easy runs against an easy ceiling worked out from the lactate threshold instead.
 */
export const ATHLETE = {
  /** Lactate threshold HR, estimated: all-out 5Ks average 184-189 bpm, and threshold sits about 4% below 5K race HR. */
  lthr: 177,
  /** Highest heart rates seen in races: 195-200. */
  maxHr: 198,
  /** Top of easy running, about 85% of threshold HR (just under the aerobic threshold). */
  easyCeil: 150,
  pbs: [
    { label: "5K", time: "18:45", when: "26 Aug 2026" },
    { label: "10K", time: "41:37", when: "Strava best effort" },
    { label: "15K", time: "1:02:33", when: "Strava best effort" },
    { label: "Half", time: "1:28:00", when: "Nice, 27 Apr 2025" },
  ],
  /** Two left ankle sprains this autumn (weeks of 5 Sep and 2 Nov 2026: the two mileage dips), plus older ones from football. Never scanned. GT built back slowly after each on purpose. */
  injuries: { ankleSprains: ["2026-09-05", "2026-11-02"] },
};

/** Pure: an easy or long run counts as aerobic when average HR stays under the easy ceiling and almost nothing is in zones 4-5. */
export function aerobicByHr(avgHr: number | null | undefined, z45share: number): boolean | null {
  if (typeof avgHr !== "number") return null;
  return avgHr <= ATHLETE.easyCeil && z45share < 0.1;
}
