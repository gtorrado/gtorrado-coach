"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { canTransition, withTransition } from "@/lib/ui/transition";

const TABS = [
  { href: "/", label: "Today", icon: "M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.4 1.4M7 17l-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" },
  { href: "/running", label: "Running", icon: "M13 4a2 2 0 1 0 0-.01M7 21l3-6 3 2v4m-6-9 3-3 4 1 3 3 3 1" },
  { href: "/strength", label: "Strength", icon: "M6 7v10M3 9v6m15-8v10m3-8v6M6 12h12" },
  { href: "/nutrition", label: "Fuel", icon: "M7 3v8a2 2 0 0 0 2 2v8M11 3v6M3 3v6a4 4 0 0 0 4 4m10 8V3c-2 0-4 3-4 7h4" },
];

/** Four tabs (U0). The "Ask Claudio" bar only exists when the AI tier is on (U5, Phase 5). */
export function TabBar({ ai = false }: { ai?: boolean }) {
  const path = usePathname();
  // Highlight the tapped tab straight away, before the next page arrives.
  const [pending, setPending] = useState<string | null>(null);
  const router = useRouter();
  // A tab change runs inside a View Transition that finishes when the new page has rendered.
  const arrived = useRef<(() => void) | null>(null);
  useEffect(() => { setPending(null); arrived.current?.(); arrived.current = null; }, [path]);
  const go = (e: React.MouseEvent, href: string) => {
    if (!canTransition() || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    withTransition(() => new Promise<void>((done) => {
      arrived.current = done;
      // Hold the old screen only briefly: on a slow network a longer freeze looks like the tap did nothing.
      // Past this, the page underneath shows the loading skeleton and the progress bar below.
      setTimeout(done, 300);
      router.push(href);
    }));
  };
  if (path.startsWith("/login")) return null;
  const tab = TABS.find((t) => (t.href === "/" ? path === "/" : path.startsWith(t.href)))?.label.toLowerCase() ?? "coach";
  return (
    <>
      {ai && !path.startsWith("/coach") && (
        <Link href={`/coach?tab=${tab}`} aria-label="Ask Claudio" className="ask-bar" style={{ bottom: "calc(70px + env(safe-area-inset-bottom))" }}>
          Ask Claudio anything…
          <span className="ask-send" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
          </span>
        </Link>
      )}
      {pending && <div className="nav-progress" role="progressbar" aria-label="Loading page" />}
      <nav className="tab-bar fixed inset-x-0 bottom-0 z-10"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <ul className="mx-auto flex max-w-xl justify-around">
          {TABS.map((t) => {
            const here = t.href === "/" ? path === "/" : path.startsWith(t.href);
            const active = pending ? pending === t.href : here;
            return (
              <li key={t.href}>
                <Link href={t.href} onClick={(e) => { if (here) return; setPending(t.href); go(e, t.href); }} aria-current={active ? "page" : undefined} className={`tab-link flex w-16 flex-col items-center gap-0.5 py-2 text-[11px] ${active ? "text-accent" : "muted"}`}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
