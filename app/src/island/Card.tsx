import { useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform, type MotionValue, type TargetAndTransition } from "motion/react";
import { Peg } from "./Peg";
import type { Item } from "./types";
import { CARD_W, cardX, edgeFade, ropeY } from "./layout";
import { spring, STAGGER_S, swing } from "./motion";

type Props = {
  item: Item;
  /// Position in the whole row; `count` is the row length and `offset` the scroll.
  index: number;
  count: number;
  offset: MotionValue<number>;
  width: number;
  /// Entrance order among the cards that mount together.
  stagger: number;
  /// The whole clothesline is closing: exit by flying off instead of a quick lift.
  closing: boolean;
  /// Where a newly captured card flies in from (the pill), or null for a normal entrance.
  flyFrom: { x: number; y: number } | null;
  onHover: (on: boolean) => void;
  onCycle: () => void;
  onRemove: () => void;
};

const DRAG_PX = 4;
const time = (ms: number) => new Date(ms).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

export function Card({ item, index, count, offset, width, stagger, closing, flyFrom, onHover, onCycle, onRemove }: Props) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const flashTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const usedSinceEnter = useRef(false);

  // Slot and row length animate, so reordering and filtering glide; scrolling moves `offset`.
  const slot = useMotionValue(index);
  const n = useMotionValue(count);
  useEffect(() => {
    if (reduce) {
      slot.set(index);
      n.set(count);
      return;
    }
    const a = animate(slot, index, spring);
    const b = animate(n, count, spring);
    return () => {
      a.stop();
      b.stop();
    };
  }, [index, count, reduce]);
  const cx = useTransform(() => cardX(slot.get(), n.get(), width, offset.get()));
  const left = useTransform(() => cx.get() - CARD_W / 2);
  const top = useTransform(() => ropeY(cx.get(), width) - 6);
  const fade = useTransform(() => edgeFade(cx.get(), width));
  // Cards faded out past the rope ends must not catch clicks.
  const [gone, setGone] = useState(() => fade.get() < 0.5);
  useMotionValueEvent(fade, "change", (v) => setGone(v < 0.5));

  // A card can unmount under the cursor (clothesline closed, page changed) without a
  // mouseleave; still move a just-copied card to the front.
  useEffect(
    () => () => {
      if (usedSinceEnter.current) invoke("touch_item", { id: item.id });
    },
    [item.id],
  );

  const flash = (set: (on: boolean) => void, ms: number) => {
    window.clearTimeout(flashTimer.current);
    set(true);
    flashTimer.current = window.setTimeout(() => set(false), ms);
  };
  const copy = () =>
    invoke("copy_item", { id: item.id })
      .then(() => {
        usedSinceEnter.current = true;
        flash(setCopied, 900);
      })
      .catch(() => flash(setFailed, 1500));

  // Click copies; moving DRAG_PX turns it into a drag (images start a file drag, text does nothing).
  const onMouseDown = (e: React.MouseEvent) => {
    const x0 = e.screenX;
    const y0 = e.screenY;
    let moved = false;
    const move = (m: MouseEvent) => {
      if (Math.hypot(m.screenX - x0, m.screenY - y0) <= DRAG_PX) return;
      moved = true;
      if (item.kind === "image" && item.path) {
        cleanup();
        startDrag({ item: [item.path], icon: item.thumb ?? item.path }).catch(() => {});
      }
    };
    const up = () => {
      cleanup();
      if (!moved) copy();
    };
    const cleanup = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  const enter = () => {
    setHover(true);
    usedSinceEnter.current = false;
    onHover(true);
  };
  const leave = () => {
    setHover(false);
    onHover(false);
    if (usedSinceEnter.current) invoke("touch_item", { id: item.id });
  };

  const x0 = cardX(index, count, width, offset.get());
  const y0 = ropeY(x0, width);
  return (
    <motion.div className="hang" style={{ x: left, y: top, opacity: fade, pointerEvents: gone ? "none" : undefined }}>
    <motion.div
      className="hang-body"
      style={{ originY: 0 }}
      custom={closing}
      variants={{
        exit: (closing: boolean) =>
          reduce
            ? { opacity: 0 }
            : closing
              ? // Rope goes taut first while the card stays put, then it flies off.
                {
                  y: [0, 0, -320],
                  rotate: [0, 0, item.id % 2 ? 14 : -14],
                  opacity: [1, 1, 0],
                  transition: { duration: 0.85, times: [0, 0.38, 1], ease: "easeIn", delay: stagger * 0.025 },
                }
              : { opacity: 0, y: -140, transition: { duration: 0.2 } },
      }}
      initial={
        reduce
          ? { opacity: 0 }
          : flyFrom
            ? { opacity: 0, scale: 0.4, x: flyFrom.x - x0, y: flyFrom.y - y0 }
            : { opacity: 0, y: -140 }
      }
      animate={(reduce ? { opacity: 1 } : { opacity: 1, scale: 1, x: 0, y: 0, ...(flyFrom ? { rotate: [...swing.rotate] } : {}) }) as TargetAndTransition}
      exit="exit"
      transition={reduce ? { duration: 0.15 } : { ...spring, delay: flyFrom ? 0 : stagger * STAGGER_S, rotate: { ...swing.transition, delay: 0.35 } }}
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      <Peg mark={item.mark} onClick={onCycle} hit={!gone} />
      <div data-hit={gone ? undefined : ""} className={`card${hover ? " hover" : ""}`} onMouseDown={onMouseDown} role="button" aria-label="Klik untuk salin">
        {item.kind === "image" && item.path ? (
          <img src={convertFileSrc(item.thumb ?? item.path)} draggable={false} alt="" />
        ) : (
          <p className="card-text">{item.text}</p>
        )}
        <span className="chip">{time(item.created_ms)}</span>
        {hover && !copied && !failed && (
          <div className="actions" onMouseDown={(e) => e.stopPropagation()}>
            <button onClick={copy}>Salin</button>
            <button onClick={onRemove}>Hapus</button>
          </div>
        )}
        {copied && <div className="copied">Tersalin</div>}
        {failed && <div className="copied">Gagal menyalin</div>}
      </div>
    </motion.div>
    </motion.div>
  );
}
