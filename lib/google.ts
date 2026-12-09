/** Google OAuth (sign-in, Calendar read, and writing the strength events) and the Calendar API, without an auth library. */
import { decrypt, encrypt } from "./crypto";
import { env } from "./env";
import { getSetting, setSetting } from "./settings";

// calendar.events lets the app add GT's planned strength sessions to their own calendar (it can't touch calendar settings).
export const WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.readonly", WRITE_SCOPE];
const REFRESH_KEY = "google_refresh_token";
const SCOPES_KEY = "google_scopes";
/** Set when Google refuses the stored refresh token (expired or revoked); cleared by the next sign-in. */
const DEAD_KEY = "google_token_dead";

export function redirectUri() {
  return `${env("APP_URL")}/api/auth/callback`;
}

export function authUrl(state: string, forceConsent: boolean) {
  const p = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    include_granted_scopes: "true",
    login_hint: process.env.ALLOWED_EMAIL ?? "",
    state,
  });
  // Google only returns a refresh token on consent; ask for it until we have one stored.
  if (forceConsent) p.set("prompt", "consent");
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; id_token?: string; scope?: string };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), ...body }),
  });
  if (!r.ok) throw new Error(`Google token error ${r.status}: ${await r.text()}`);
  return r.json();
}

/** Exchange the callback code. Returns the verified email. Stores the refresh token encrypted. */
export async function exchangeCode(code: string): Promise<{ email: string; hasCalendar: boolean }> {
  const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!t.id_token) throw new Error("No id_token from Google");
  // The id_token comes straight from Google's token endpoint over TLS, so its claims can be read directly.
  const claims = JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString());
  if (!claims.email_verified) throw new Error("Google email not verified");
  const email = String(claims.email).toLowerCase();
  if (email !== env("ALLOWED_EMAIL").toLowerCase()) return { email, hasCalendar: false };
  if (t.refresh_token) { await setSetting(REFRESH_KEY, encrypt(t.refresh_token)); await setSetting(DEAD_KEY, ""); cached = null; }
  if (t.scope) await setSetting(SCOPES_KEY, t.scope);
  return { email, hasCalendar: (t.scope ?? "").includes("calendar.readonly") };
}

export async function hasRefreshToken() {
  return Boolean(await getSetting(REFRESH_KEY));
}

/** True once GT has signed in again and allowed the app to add events. */
export async function canWriteCalendar() {
  const [token, scopes] = await Promise.all([getSetting(REFRESH_KEY), getSetting(SCOPES_KEY)]);
  return Boolean(token) && (scopes ?? "").includes(WRITE_SCOPE);
}

/** When Google last refused the stored sign-in (expired or revoked), or null while it works. */
export async function signInExpiredAt(): Promise<string | null> {
  return (await getSetting(DEAD_KEY).catch(() => null)) || null;
}

/** Pure: Google's answer when a refresh token is expired or revoked. */
export const isDeadToken = (message: string) => /invalid_grant/.test(message);

/**
 * Ask Google for consent (and so a fresh refresh token) until the stored token also covers writing events,
 * and whenever the stored one has died: without consent Google sends no new refresh token.
 */
export async function needsConsent() {
  return !(await canWriteCalendar()) || Boolean(await signInExpiredAt());
}

// Keyed by the stored refresh token: after GT signs in again (say, to allow writing events),
// an access token from the old sign-in must not be reused, or it lacks the new permission.
let cached: { key: string; token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  const stored = await getSetting(REFRESH_KEY);
  if (!stored) throw new Error("Google Calendar isn't connected: sign in again from Settings.");
  if (cached && cached.key === stored && cached.exp > Date.now() + 60_000) return cached.token;
  const t = await tokenRequest({ refresh_token: decrypt(stored), grant_type: "refresh_token" }).catch(async (e: Error) => {
    if (!isDeadToken(e.message)) throw e;
    if (!(await signInExpiredAt())) await setSetting(DEAD_KEY, new Date().toISOString());
    throw new Error("Your Google sign-in has expired: tap Reconnect Google on Today (or Settings) and sign in again.");
  });
  cached = { key: stored, token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return t.access_token;
}

async function gcal<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = `https://www.googleapis.com/calendar/v3${path}?${new URLSearchParams(params)}`;
  const r = await fetch(url, { headers: { authorization: `Bearer ${await accessToken()}` } });
  if (!r.ok) throw new Error(`Google Calendar ${r.status}: ${await r.text()}`);
  return r.json();
}

/** Write to the Calendar API. Returns null for a 404/410 (the event was deleted in Google). */
async function gcalWrite<T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T | null> {
  const r = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    method,
    headers: { authorization: `Bearer ${await accessToken()}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Error(`Google Calendar ${r.status}: ${await r.text()}`);
  return method === "DELETE" ? ({} as T) : r.json();
}

/** An event the app writes: all-day (date) or timed (dateTime in London). */
export type NewEvent = {
  summary: string; description: string; colorId?: string;
  start: { date: string } | { dateTime: string; timeZone: string };
  end: { date: string } | { dateTime: string; timeZone: string };
  extendedProperties?: { private: Record<string, string> };
};

export async function insertEvent(calendarId: string, e: NewEvent): Promise<GEvent> {
  return (await gcalWrite<GEvent>("POST", `/calendars/${encodeURIComponent(calendarId)}/events`, e))!;
}

/**
 * Pure: a PATCH merges into the event's start/end, so turning an all-day event into a timed one (a session done)
 * must clear "date" (and the reverse "dateTime"), or Google answers 400 "Invalid start time".
 */
export function patchBody(e: Partial<NewEvent>): Record<string, unknown> {
  const when = (w: NewEvent["start"] | undefined) => !w ? undefined : "date" in w ? { date: w.date, dateTime: null, timeZone: null } : { ...w, date: null };
  const out: Record<string, unknown> = { ...e };
  if (e.start) out.start = when(e.start);
  if (e.end) out.end = when(e.end);
  return out;
}

/** Null when the event no longer exists. */
export async function patchEvent(calendarId: string, id: string, e: Partial<NewEvent>): Promise<GEvent | null> {
  const r = await gcalWrite<GEvent>("PATCH", `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(id)}`, patchBody(e));
  // A deleted event can still be fetched as "cancelled"; treat it as gone.
  return r && r.status === "cancelled" ? null : r;
}

export async function deleteEvent(calendarId: string, id: string): Promise<void> {
  await gcalWrite("DELETE", `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(id)}`);
}

export type GCalendar = { id: string; summary: string; primary?: boolean };
export type GEvent = {
  id: string; status: string; summary?: string; description?: string; location?: string; updated: string;
  start: { date?: string; dateTime?: string }; end: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
};

export async function listCalendars(): Promise<GCalendar[]> {
  const r = await gcal<{ items: GCalendar[] }>("/users/me/calendarList", { maxResults: "250" });
  return r.items;
}

export async function listEvents(calendarId: string, timeMin: string, timeMax: string, opts: { tag?: string } = {}): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let pageToken: string | undefined;
  do {
    const r = await gcal<{ items: GEvent[]; nextPageToken?: string }>(`/calendars/${encodeURIComponent(calendarId)}/events`, {
      timeMin, timeMax, singleEvents: "true", orderBy: "startTime", maxResults: "250",
      // With a tag: only the live events the app made (extendedProperties.private.claudio = tag).
      ...(opts.tag ? { privateExtendedProperty: `claudio=${opts.tag}`, showDeleted: "false" } : { showDeleted: "true" }),
      ...(pageToken ? { pageToken } : {}),
    });
    out.push(...r.items);
    pageToken = r.nextPageToken;
  } while (pageToken);
  return out;
}
