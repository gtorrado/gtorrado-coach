"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

function b64ToUint8(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

export function PushToggle() {
  const [state, setState] = useState<"unsupported" | "needs-install" | "off" | "on" | "denied" | "working">("working");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState(standalone ? "unsupported" : "needs-install");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    setState("working"); setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) });
      const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), test: true }) });
      setState(r.ok ? "on" : "off");
      setMsg(r.ok ? "A test notification is on its way." : "Saving the subscription failed.");
    } catch (e) {
      setState("off"); setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  async function test() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return setState("off");
    await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), test: true }) });
    setMsg("Test sent.");
  }

  const text = {
    unsupported: "This browser can't receive notifications.",
    "needs-install": "On iPhone, notifications only work from the Home Screen app: Share → Add to Home Screen, then open it from there.",
    denied: "Notifications are blocked. Turn them on in iPhone Settings → Notifications → Coach.",
    off: "", on: "Notifications are on.", working: "…",
  }[state];
  return (
    <div className="space-y-2">
      {text && <p className="text-sm">{text}</p>}
      {state === "off" && <button onClick={enable} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white">Turn on notifications</button>}
      {state === "on" && <button onClick={test} className="rounded-lg border line px-4 py-2 text-sm">Send a test</button>}
      {msg && <p className="muted text-xs">{msg}</p>}
    </div>
  );
}

export function ActionButton({ url, label, done }: { url: string; label: string; done: string }) {
  const [status, setStatus] = useState("");
  const router = useRouter();
  return (
    <div className="flex items-center gap-3">
      <button disabled={status === "…"} onClick={async () => {
        setStatus("…");
        try {
          const r = await fetch(url, { method: "POST" });
          const d = await r.json();
          if (r.ok) router.refresh();
          setStatus(r.ok ? `${done}${d.counts ? `: ${Object.entries(d.counts).map(([k, v]) => `${k} ${v === -1 ? "not found" : v}`).join(", ")}` : ""}${d.loaded ? `: ${d.loaded.length ? d.loaded.join(", ") : "no changes"}` : ""}` : `Failed: ${d.error ?? r.status}`);
        } catch { setStatus("Failed"); }
      }} className="rounded-lg border line px-4 py-2 text-sm">{label}</button>
      {status && <span className="muted text-xs">{status}</span>}
    </div>
  );
}
