"use client";
import { useState } from "react";
import type { LoggedView } from "@/lib/strength-log-load";
import { DoneSheet } from "./strength-done";

/** Demo only: opens the done-session sheet straight away, for screenshots. */
export function DoneSheetPreview({ v }: { v: LoggedView }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" id="open-done" className="chip" onClick={() => setOpen(true)}>Open done session</button>
      {open && <DoneSheet v={v} onClose={() => setOpen(false)} />}
    </>
  );
}
