/** Public (no sign-in): Google asks for terms of service before the sign-in can be published. */
export const metadata = { title: "Terms · Claudio PT" };

export default function Terms() {
  return (
    <article className="mx-auto max-w-prose space-y-3 py-8 text-sm leading-relaxed">
      <h1 className="large-title">Terms</h1>
      <p>Claudio PT is a personal, non-commercial training app for its owner only. It is offered as is, without any warranty.</p>
      <p>Its training suggestions are general guidance, not medical advice.</p>
    </article>
  );
}
