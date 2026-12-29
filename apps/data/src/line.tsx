import type { Lang } from "../../../messages.js";
import { type Texts, counted, fill, format } from "./text";

const MAX_BLOCKS = 260;

/** The picture of the page: held rows queue at a runway holding line, and the others are past it. */
export function Line({ held, cleared, name, note, busy, t, lang }: { held: number | null; cleared: number | null; name: string; note: string; busy: boolean; t: Texts; lang: Lang }) {
  const each = Math.max(1, Math.ceil(((held ?? 0) + (cleared ?? 0)) / MAX_BLOCKS));
  const blocks = (n: number | null) => Array.from({ length: Math.ceil((n ?? 0) / each) }, (_, i) => <i key={i} />);
  return (
    <section className="line" aria-label={name} aria-busy={busy}>
      <div className="held">
        <p><strong>{held === null ? "…" : format(held, lang)}</strong> {t.held}</p>
        <div className="blocks" aria-hidden="true">{blocks(held)}</div>
      </div>
      <div className="mark" aria-hidden="true" />
      <div className="cleared">
        <p><strong>{cleared === null ? "…" : format(cleared, lang)}</strong> {t.cleared}</p>
        <div className="blocks" aria-hidden="true">{blocks(cleared)}</div>
      </div>
      <p className="caption">{name}. {fill(t.eachBlock, counted(each, "row", lang))} {note} {busy && t.working}</p>
    </section>
  );
}
