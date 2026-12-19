import { useState } from "react";
import { motion } from "motion/react";
import { FILTERS, type Filter } from "./types";
import { ropeY } from "./layout";

const PEG_X = 44;

/// Left end of the rope: a clothes peg holding a tag with the active filter; the tag opens the menu.
export function FilterPeg({ filter, width, onChange }: { filter: Filter; width: number; onChange: (f: Filter) => void }) {
  const [open, setOpen] = useState(false);
  const label = FILTERS.find((f) => f.value === filter)!.label;
  return (
    <motion.div className="filter-peg" style={{ left: PEG_X, top: ropeY(PEG_X, width) - 12 }} exit={{ opacity: 0, transition: { duration: 0.3 } }}>
      <button
        data-hit
        className={`filter-tag${filter !== "semua" ? " active" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Filter: ${label}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="filter-clip" aria-hidden>
          <span className="peg-spring" />
        </span>
        <span className="filter-label">{label}</span>
        <svg width="8" height="5" viewBox="0 0 8 5" aria-hidden>
          <path d="M1 1l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div data-hit className="menu" role="menu">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              role="menuitemradio"
              aria-checked={f.value === filter}
              onClick={() => {
                onChange(f.value);
                setOpen(false);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}
