/** Public (no sign-in): Google asks for a privacy policy before the sign-in can be published. */
export const metadata = { title: "Privacy · Claudio PT" };

export default function Privacy() {
  return (
    <article className="mx-auto max-w-prose space-y-3 py-8 text-sm leading-relaxed">
      <h1 className="large-title">Privacy</h1>
      <p>Claudio PT is a private training app built for one person, its owner. Nobody else can sign in.</p>
      <p>With the owner&apos;s Google sign-in it reads their Google Calendar (training plans and Runna sessions) and writes their strength sessions to a calendar of their own. It also reads the owner&apos;s Garmin and Hevy training data.</p>
      <p>That data is stored in the app&apos;s own database, used only to coach the owner, and never sold, shared or shown to anyone else. The Google sign-in can be removed at any time from the Google account&apos;s security settings.</p>
    </article>
  );
}
