import type { Mark } from "./types";

export const PEG_COLOR: Record<Mark, string> = { none: "#8A8A8F", tandai: "#F5C518", jepit: "#FF6A2B" };
const LABEL: Record<Mark, string> = { none: "Penjepit: klik untuk Tandai", tandai: "Ditandai: klik untuk Jepit", jepit: "Dijepit: klik untuk lepas" };

/// Clothes peg on the rope. Temporary items get a thin grey peg; marked ones a wider colored peg.
export function Peg({ mark, onClick, hit = true }: { mark: Mark; onClick: () => void; hit?: boolean }) {
  const wide = mark !== "none";
  return (
    <button
      data-hit={hit ? "" : undefined}
      className="peg"
      aria-label={LABEL[mark]}
      title={LABEL[mark]}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      style={{ width: wide ? 14 : 8, height: wide ? 30 : 24, background: PEG_COLOR[mark] }}
    >
      <span className="peg-spring" />
    </button>
  );
}
