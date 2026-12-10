import { useEffect } from "react";
import { Link } from "react-router";
import { PageShell } from "../components/HUD";
import Reveal from "../components/Reveal";
import { LEGAL_DOCS } from "../content/legal";

const KICKERS = {
  privacy: "sector 09 — data notice",
  imprint: "sector 09 — imprint",
};

/** Set the tab title and the meta description for the document being shown. */
function useDocumentMeta(doc) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${doc.title} — n1code`;

    let meta = document.querySelector('meta[name="description"]');
    const created = !meta;
    if (created) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "description");
      document.head.appendChild(meta);
    }
    const previousDescription = created ? null : meta.getAttribute("content");
    meta.setAttribute("content", doc.summary);

    return () => {
      document.title = previousTitle;
      if (created) meta.remove();
      else if (previousDescription === null) meta.removeAttribute("content");
      else meta.setAttribute("content", previousDescription);
    };
  }, [doc]);
}

/**
 * Renders one legal document: privacy notice or imprint.
 *
 * The copy lives in `src/content/legal.js`; this component only lays it out in
 * the same shell the other detail routes use, so the pages stay in the same
 * visual world.
 */
export default function Legal({ kind = "privacy" }) {
  const doc = LEGAL_DOCS[kind] ?? LEGAL_DOCS.privacy;
  useDocumentMeta(doc);

  return (
    <PageShell>
      <div className="flex flex-col gap-6">
        <Reveal>
          <Link
            to="/"
            className="group inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 transition-colors hover:text-sky-aqua-300"
          >
            <span className="transition-transform group-hover:-translate-x-1">←</span>
            overview
          </Link>
        </Reveal>

        <Reveal variant="fade-up" delay={60}>
          <p className="kicker">
            <span className="text-sky-aqua-500/70">[</span>
            {KICKERS[kind] ?? KICKERS.privacy}
            <span className="text-sky-aqua-500/70">]</span>
          </p>
        </Reveal>

        <Reveal variant="fade-up" delay={120}>
          <h1 className="font-display text-5xl font-bold tracking-tight text-slate-50 sm:text-6xl">
            {doc.title}
          </h1>
        </Reveal>

        <Reveal variant="fade-up" delay={180}>
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-slate-500">
            last updated {doc.lastUpdated}
          </p>
        </Reveal>
      </div>

      <article className="legal-prose mt-12">
        {doc.sections.map((section) => (
          <section key={section.id} id={section.id} className="scroll-mt-28">
            <h2>{section.heading}</h2>
            {section.body.map((item, index) =>
              typeof item === "string" ? (
                <p key={`${section.id}-p-${index}`}>{item}</p>
              ) : (
                <ul key={`${section.id}-ul-${index}`}>
                  {item.list.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              )
            )}
          </section>
        ))}
      </article>
    </PageShell>
  );
}

export function PrivacyPage() {
  return <Legal kind="privacy" />;
}

export function ImprintPage() {
  return <Legal kind="imprint" />;
}
