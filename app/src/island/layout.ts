import type { AccessState, Filter } from "./types";
// Clothesline geometry: a parabola from the top-left corner to the top-right corner.
// Cards hang side by side; when they do not fit, the row scrolls along the rope.

export const ROPE_TOP = 34;
export const SAG = 110;
export const CARD_W = 132;
/// Space kept at each rope end; the left one holds the filter peg.
export const LEFT_MARGIN = 104;
/// Card centre to card centre.
export const STEP = CARD_W + 16;

export function ropeY(x: number, width: number, sag = SAG): number {
  const t = x / width;
  return ROPE_TOP + 4 * sag * t * (1 - t);
}

/// Quadratic curve whose control point sits at twice the sag, so the midpoint sags by `sag`.
export function ropePath(width: number, sag = SAG): string {
  return `M 0 ${ROPE_TOP} Q ${width / 2} ${ROPE_TOP + 2 * sag} ${width} ${ROPE_TOP}`;
}

const span = (count: number) => (count - 1) * STEP + CARD_W;
const room = (width: number) => width - 2 * LEFT_MARGIN;

/// How far the row can scroll: 0 when every card fits between the margins.
export function maxOffset(count: number, width: number): number {
  return Math.max(0, span(count) - room(width));
}

/// Centre x of card `index` (may be fractional while animating). Centred when the row fits.
export function cardX(index: number, count: number, width: number, offset: number): number {
  if (maxOffset(count, width) === 0) return width / 2 + (index - (count - 1) / 2) * STEP;
  return LEFT_MARGIN + CARD_W / 2 + index * STEP - offset;
}

/// 1 inside the margins, fading to 0 once a card centre reaches the margin (half past it).
export function edgeFade(x: number, width: number): number {
  const from = LEFT_MARGIN;
  const to = LEFT_MARGIN + CARD_W / 2;
  const t = Math.min(x - from, width - x - from) / (to - from);
  return Math.max(0, Math.min(1, t));
}

/// Indices worth rendering at `offset`: those on screen plus a spare one on the left, two on the right.
export function visibleRange(count: number, width: number, offset: number): { from: number; to: number } {
  if (count === 0) return { from: 0, to: 0 };
  const from = Math.max(0, Math.floor(offset / STEP) - 1);
  const to = Math.min(count, Math.ceil((offset + room(width)) / STEP) + 2);
  return { from, to };
}

/// What an empty clothesline says, and whether it offers "Buka Pengaturan Sistem".
export function emptyMessage(a: AccessState, filter: Filter): { text: string; settings: boolean; source?: "clip" } {
  if (filter === "dijepit") return { text: "Belum ada yang dijepit.", settings: false };
  if (filter === "ditandai") return { text: "Belum ada yang ditandai.", settings: false };
  if (a.shots === "denied") return { text: "Stiq tidak bisa membaca folder screenshot.", settings: true };
  if (a.clip === "denied") return { text: "Stiq tidak bisa membaca clipboard.", settings: true, source: "clip" };
  if (a.shots === "off" && a.clip === "off") return { text: "Capture mati. Nyalakan dari menu Stiq.", settings: false };
  return { text: "Jemuran masih kosong. Salin sesuatu atau ambil screenshot.", settings: false };
}
