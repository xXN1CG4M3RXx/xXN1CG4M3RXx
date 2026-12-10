import { Link } from "react-router";

/**
 * Shared footer: the copyright line plus the legal links. Extracted from the
 * inline footer the overview used to carry so /privacy, /imprint and / can
 * render exactly the same block.
 */
export default function Footer() {
  return (
    <footer className="border-t border-white/5 px-4 py-10 text-center">
      <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-slate-600">
        © {new Date().getFullYear()} n1code — built with react, firebase and too much coffee
      </p>
      <nav aria-label="Legal" className="mt-4 flex items-center justify-center gap-5">
        <Link
          to="/imprint"
          className="font-mono text-[10px] uppercase tracking-[0.24em] text-slate-500 transition-colors hover:text-sky-aqua-300"
        >
          imprint
        </Link>
        <Link
          to="/privacy"
          className="font-mono text-[10px] uppercase tracking-[0.24em] text-slate-500 transition-colors hover:text-sky-aqua-300"
        >
          privacy
        </Link>
      </nav>
    </footer>
  );
}
