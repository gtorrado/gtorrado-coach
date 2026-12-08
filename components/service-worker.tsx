"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/**
 * U8: registers the service worker, refreshes the page when the worker has a newer copy than the one shown or the
 * app comes back to the front after more than a minute,
 * shows an "Offline" strip, and keeps the app-icon badge in step (a check-in or proposal waiting).
 */
export function ServiceWorker() {
  const router = useRouter();
  const path = usePathname();
  const [offline, setOffline] = useState(false);
  const [, start] = useTransition();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // In `next dev` the static file names don't change between edits, so the worker's cache-first copy would keep
    // serving old code. Remove any worker and its caches there; production is unchanged.
    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
      caches?.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
      return;
    }
    navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.active?.postMessage({ type: "warm" })).catch(() => {});
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "fresh" && e.data.path === window.location.pathname) start(() => router.refresh());
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [router]);

  // Fresh data whenever the app is opened. On iPhone a home-screen app often comes back from the background without
  // reloading, so the page on screen can be hours old (a session done since then wouldn't show). And a cold open is
  // served from the worker's saved copy, whose "fresh copy" message can arrive before the page is listening.
  useEffect(() => {
    if (path.startsWith("/login")) return;
    if (navigator.serviceWorker?.controller) start(() => router.refresh());
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 60_000 && navigator.onLine) start(() => router.refresh());
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // Once per app open, not per tab change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const set = () => setOffline(!navigator.onLine);
    set();
    window.addEventListener("online", set); window.addEventListener("offline", set);
    return () => { window.removeEventListener("online", set); window.removeEventListener("offline", set); };
  }, []);

  // Badge: how many things are waiting for a tap. Checked on open and whenever the app comes back to the front.
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    const check = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const r = await fetch("/api/badge", { cache: "no-store" }).catch(() => null);
      const d = r?.ok ? ((await r.json().catch(() => null)) as { count?: number } | null) : null;
      if (d?.count == null) return;
      await (d.count > 0 ? nav.setAppBadge!(d.count) : nav.clearAppBadge?.())?.catch(() => {});
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [path]);

  if (path.startsWith("/login") || !offline) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-30 flex justify-center" style={{ paddingTop: "calc(env(safe-area-inset-top) + 4px)" }}>
      <span className="rounded-full bg-[var(--card)] px-3 py-1 text-xs font-medium shadow-sm">Offline · showing your last saved copy</span>
    </div>
  );
}

/** "Updated 18:40": when the numbers on this page were put together (a saved copy shows its own time). */
export function UpdatedAt({ at, extra }: { at: string; extra?: string }) {
  const t = new Date(at);
  const today = new Date().toDateString() === t.toDateString();
  const time = t.toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", ...(today ? {} : { day: "numeric", month: "short" }) });
  return <p className="muted text-center text-xs tabular-nums" suppressHydrationWarning>Updated {time}{extra ? ` · ${extra}` : ""}</p>;
}
