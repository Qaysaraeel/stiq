import { convertFileSrc } from "@tauri-apps/api/core";
import { motion, useReducedMotion } from "motion/react";
import { spring } from "./motion";
import type { Item } from "./types";

export const PILL_W = 360;
export const PILL_H = 64;

/// Capture notification that grows out of the notch. Click opens the clothesline.
export function Pill({ item, onOpen, onHold }: { item: Item; onOpen: () => void; onHold: (on: boolean) => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      data-hit
      className="pill"
      style={{ left: `calc(50% - ${PILL_W / 2}px)`, width: PILL_W, height: PILL_H, originY: 0 }}
      initial={reduce ? { opacity: 0 } : { scaleX: 0.5, scaleY: 0.5, opacity: 0 }}
      animate={{ scaleX: 1, scaleY: 1, opacity: 1 }}
      exit={reduce ? { opacity: 0 } : { scaleX: 0.5, scaleY: 0.4, opacity: 0, transition: { duration: 0.18 } }}
      transition={reduce ? { duration: 0.15 } : spring}
      onClick={onOpen}
      onMouseEnter={() => onHold(true)}
      onMouseLeave={() => onHold(false)}
      aria-label="Item baru tertangkap. Klik untuk membuka jemuran"
    >
      {item.kind === "image" && item.path ? (
        <img className="pill-thumb" src={convertFileSrc(item.thumb ?? item.path)} alt="" />
      ) : (
        <span className="pill-thumb text">Aa</span>
      )}
      <span className="pill-text">{item.kind === "image" ? "Gambar tertangkap" : item.text}</span>
    </motion.button>
  );
}
