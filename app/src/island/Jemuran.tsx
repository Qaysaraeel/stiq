import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { animate, AnimatePresence, motion, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { BOUNCE, spring } from "./motion";
import { Pill } from "./Pill";
import { Card } from "./Card";
import { FilterPeg } from "./EndPegs";
import { useHitRegions, useItems } from "./hooks";
import { emptyMessage, maxOffset, ropePath, ropeY, SAG, STEP, visibleRange } from "./layout";
import type { AccessState, CycleResult, Filter, Item } from "./types";
import { pickDrop } from "./drop";

type Toast = { text: string; undoIds?: number[] } | null;
/// Invisible strips along the rope that catch two-finger scrolling (the panel is click-through elsewhere).
const ropeHits = (W: number) =>
  Array.from({ length: 24 }, (_, i) => {
    const x = ((i + 0.5) * W) / 24;
    return { left: (i * W) / 24, top: ropeY(x, W) - 13, width: W / 24 };
  });

/// Moves the panel to the screen under the cursor; returns that screen's width (the window's own in preview).
const followCursor = () =>
  invoke<number | null>("follow_cursor")
    .then((w) => (typeof w === "number" ? w : window.innerWidth))
    .catch(() => window.innerWidth);

export function Jemuran() {
  const [W, setW] = useState(window.innerWidth);
  const ROPE_HITS = useMemo(() => ropeHits(W), [W]);
  const [access, setAccess] = useState<AccessState>({ shots: "on", clip: "on" });
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("semua");
  const offset = useMotionValue(0);
  // Coarse scroll position: re-render only when a card enters or leaves the rendered range.
  const [scrollSlot, setScrollSlot] = useState(0);
  useMotionValueEvent(offset, "change", (v) => setScrollSlot(Math.floor(v / STEP)));
  const [hovering, setHovering] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const root = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [bump, setBump] = useState(0);
  const [latest, setLatest] = useState<Item | null>(null);
  const [flyId, setFlyId] = useState<number | null>(null);
  // Bump value at the moment the clothesline opened: that mount plays the open animation.
  const [openBump, setOpenBump] = useState(0);
  const bumpRef = useRef(0);
  bumpRef.current = bump;
  const [notify, setNotify] = useState(false);
  const notifyTimer = useRef<number | undefined>(undefined);
  const openRef = useRef(open);
  openRef.current = open;
  const items = useItems(filter, hovering);
  const range = visibleRange(items.length, W, scrollSlot * STEP);
  useHitRegions(root);

  useEffect(() => {
    const un = listen("toggle-jemuran", () => (openRef.current ? close() : openJemuran()));
    const added = listen<Item>("item-added", (e) => {
      setLatest(e.payload);
      if (openRef.current) {
        animate(offset, 0, spring);
        setFlyId(e.payload.id);
        setBump((b) => b + 1);
      } else followCursor().then((w) => {
        setW(w);
        holdPill(false);
      });
    });
    invoke<AccessState | null>("get_access").then((a) => a && setAccess(a));
    const accessChanged = listen<AccessState>("access-changed", (e) => setAccess(e.payload));
    const cleared = listen<number[]>("cleared", (e) => {
      if (e.payload.length > 0) show({ text: `${e.payload.length} item sementara dibersihkan`, undoIds: e.payload }, 5000);
    });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", esc);
    return () => {
      un.then((f) => f());
      added.then((f) => f());
      cleared.then((f) => f());
      accessChanged.then((f) => f());
      window.removeEventListener("keydown", esc);
    };
  }, []);

  // Keep the scroll inside the row after items disappear or the filter changes.
  useEffect(() => {
    const max = maxOffset(items.length, W);
    if (offset.get() > max) offset.set(max);
  }, [items.length]);

  // Drag-in: an image file or text dropped on the rope or a card becomes a card.
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    const d = pickDrop([...e.dataTransfer.files], e.dataTransfer.getData("text/plain"));
    try {
      if (!d) show({ text: "Hanya gambar atau teks" }, 2500);
      else if (d.kind === "text") await invoke("add_dropped_text", { text: d.text });
      else await invoke("add_dropped_image", new Uint8Array(await d.file.arrayBuffer()));
    } catch (err) {
      show({ text: String(err) }, 2500);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    offset.set(Math.max(0, Math.min(maxOffset(items.length, W), offset.get() + d)));
  };

  // Pill stays ~4 s after a capture or after the cursor leaves it; it stays while hovered.
  function holdPill(hovered: boolean) {
    window.clearTimeout(notifyTimer.current);
    setNotify(true);
    if (!hovered) notifyTimer.current = window.setTimeout(() => setNotify(false), 4000);
  }
  // Cards unmount without mouseleave when closing; unfreeze the order explicitly.
  // Cards read `closing` for their fly-off exit, so it renders once before they unmount.
  function close() {
    setHovering(false);
    setClosing(true);
    requestAnimationFrame(() => setOpen(false));
  }
  async function openJemuran() {
    setW(await followCursor());
    window.clearTimeout(notifyTimer.current);
    setNotify(false);
    setFlyId(null);
    offset.set(0);
    setClosing(false);
    setOpenBump(bumpRef.current);
    setOpen(true);
  }

  const show = (t: Toast, ms: number) => {
    window.clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };

  const cycle = (it: Item) =>
    invoke<CycleResult | null>("cycle_mark", { id: it.id }).then((r) => r?.pin_limit_hit && show({ text: "Maksimal 3 jepit" }, 2500));

  const remove = (it: Item) => {
    setHovering(false);
    invoke("remove_item", { id: it.id });
    show({ text: "Item dihapus", undoIds: [it.id] }, 5000);
  };

  return (
    <div ref={root} className="stage" style={{ width: W }}>
      <AnimatePresence>
        {!open && notify && latest && <Pill key="pill" item={latest} onOpen={openJemuran} onHold={holdPill} />}
      </AnimatePresence>
      <AnimatePresence>
      {open && (
        <motion.div
          key="jemuran"
          className={`jemuran${dropping ? " dropping" : ""}`}
          onWheel={onWheel}
          onDragOver={(e) => {
            e.preventDefault();
            setDropping(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false);
          }}
          onDrop={onDrop} exit={{ opacity: reduce ? 0 : 1, transition: { duration: reduce ? 0.2 : 1.2 } }}>
          <svg className="rope" width={W} height={220} aria-hidden>
            {["rope-halo", "rope-line"].map((cls) => (
              <motion.path
                key={`${cls}-${bump}`}
                className={cls}
                initial={{ d: ropePath(W, bump === openBump && !reduce ? 0 : SAG) }}
                animate={{ d: reduce || bump === openBump ? ropePath(W, SAG) : [ropePath(W, SAG + BOUNCE), ropePath(W, SAG)] }}
                // Close: the rope pulls taut, then fades once the cards have flown off.
                exit={{ d: ropePath(W, 0), opacity: [1, 1, 0], transition: { d: { duration: 0.32, ease: "easeOut" }, opacity: { duration: 1.1, times: [0, 0.75, 1] } } }}
                transition={bump === openBump ? spring : { duration: 0.6, ease: "easeOut" }}
              />
            ))}
          </svg>
          {ROPE_HITS.map((r, i) => (
            <div key={i} data-hit className="rope-hit" style={r} />
          ))}
          <FilterPeg
            filter={filter}
            width={W}
            onChange={(f) => {
              setFilter(f);
              offset.set(0);
            }}
          />
          {items.length === 0 && !closing && <Empty access={access} filter={filter} width={W} />}
          <AnimatePresence propagate>
            {items.slice(range.from, range.to).map((it, i) => (
              <Card
                key={it.id}
                item={it}
                index={range.from + i}
                count={items.length}
                offset={offset}
                width={W}
                stagger={i}
                closing={closing}
                flyFrom={flyId === it.id ? { x: W / 2, y: 16 } : null}
                onHover={setHovering}
                onCycle={() => cycle(it)}
                onRemove={() => remove(it)}
              />
            ))}
          </AnimatePresence>
        </motion.div>
      )}
      </AnimatePresence>
      {toast && (
        <div data-hit className="toast" role="status">
          {toast.text}
          {toast.undoIds && (
            <button
              onClick={() => {
                invoke("undo_remove", { ids: toast.undoIds });
                setToast(null);
              }}
            >
              Urungkan
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Empty({ access, filter, width }: { access: AccessState; filter: Filter; width: number }) {
  const m = emptyMessage(access, filter);
  return (
    <motion.div
      data-hit
      className="empty"
      style={{ left: width / 2, top: ropeY(width / 2, width) + 18 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { delay: 0.3 } }}
      exit={{ opacity: 0 }}
    >
      <span>{m.text}</span>
      {m.settings && <button onClick={() => invoke("open_privacy_settings", { source: m.source })}>Buka Pengaturan Sistem</button>}
    </motion.div>
  );
}
