import { NextResponse, type NextRequest } from "next/server";

/* Self-contained on purpose: Vercel's proxy bundler rejects imports from other modules
   (learned in hevy2garmin). Mirrors lib/crypto.ts sign() + lib/session.ts readSession():
   cookie = "<email>|<exp>.<base64url HMAC-SHA256 with base64-decoded SESSION_SECRET>". */
const SESSION_COOKIE = "coach_session";
let key: CryptoKey | null = null;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function valid(cookie: string | undefined): Promise<boolean> {
  if (!cookie) return false;
  const i = cookie.lastIndexOf(".");
  if (i < 0) return false;
  const payload = cookie.slice(0, i);
  const [email, exp] = payload.split("|");
  if (!email || Number(exp) < Date.now() / 1000) return false;
  if (email.toLowerCase() !== (process.env.ALLOWED_EMAIL ?? "").toLowerCase()) return false;
  key ??= await crypto.subtle.importKey("raw", b64ToBytes(process.env.SESSION_SECRET ?? "") as BufferSource,
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  try {
    return await crypto.subtle.verify("HMAC", key, b64ToBytes(cookie.slice(i + 1)) as BufferSource,
      new TextEncoder().encode(payload));
  } catch {
    return false;
  }
}

/** Everything needs your session, except sign-in, cron jobs (CRON_SECRET) and the PWA's static files. */
export async function proxy(req: NextRequest) {
  if (await valid(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  matcher: ["/((?!login|privacy|terms|api/auth|api/jobs|manifest.webmanifest|sw.js|icons|_next|favicon).*)"],
};
