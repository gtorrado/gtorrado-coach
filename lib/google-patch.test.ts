import { describe, expect, it } from "vitest";
import { patchBody } from "./google";

describe("calendar patch body", () => {
  it("clears the all-day date when an event becomes timed, and the reverse", () => {
    const timed = patchBody({ summary: "x", start: { dateTime: "2026-12-07T18:32:24", timeZone: "Europe/London" }, end: { dateTime: "2026-12-07T19:28:42", timeZone: "Europe/London" } });
    expect(timed.start).toEqual({ dateTime: "2026-12-07T18:32:24", timeZone: "Europe/London", date: null });
    expect(timed.end).toEqual({ dateTime: "2026-12-07T19:28:42", timeZone: "Europe/London", date: null });
    const allDay = patchBody({ start: { date: "2026-12-08" }, end: { date: "2026-12-09" } });
    expect(allDay.start).toEqual({ date: "2026-12-08", dateTime: null, timeZone: null });
    expect(patchBody({ summary: "y" })).toEqual({ summary: "y" });
  });
});
