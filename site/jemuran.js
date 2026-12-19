// Clothesline logic for the website demo. Geometry mirrors app/src/island/layout.ts;
// marks, order and filters mirror the app's behaviour (Peg.tsx, hooks.ts keepOrder).

export const ROPE_TOP = 34;
export const SAG = 110;
export const CARD_W = 132;
export const CARD_H = 100;
export const STEP = CARD_W + 16;
export const LEFT_MARGIN = 104;
export const MAX_PINS = 3;
export const MAX_LOOSE = 12;
export const MAX_TEXT = 2000;

export const PEG_COLOR = { none: "#8A8A8F", tandai: "#F5C518", jepit: "#FF6A2B" };
export const PEG_LABEL = {
  none: "Penjepit: klik untuk Tandai",
  tandai: "Ditandai: klik untuk Jepit",
  jepit: "Dijepit: klik untuk lepas",
};
export const FILTERS = [
  { value: "semua", label: "Semua" },
  { value: "gambar", label: "Gambar" },
  { value: "teks", label: "Teks" },
  { value: "dijepit", label: "Dijepit" },
  { value: "ditandai", label: "Ditandai" },
];

export function ropeY(x, width, sag = SAG) {
  const t = x / width;
  return ROPE_TOP + 4 * sag * t * (1 - t);
}

/// Quadratic curve whose control point sits at twice the sag, so the midpoint sags by `sag`.
export function ropePath(width, sag = SAG) {
  return `M 0 ${ROPE_TOP} Q ${width / 2} ${ROPE_TOP + 2 * sag} ${width} ${ROPE_TOP}`;
}

const span = (count) => (count - 1) * STEP + CARD_W;
const room = (width) => width - 2 * LEFT_MARGIN;

export function maxOffset(count, width) {
  return Math.max(0, span(count) - room(width));
}

export function cardX(index, count, width, offset) {
  if (maxOffset(count, width) === 0) return width / 2 + (index - (count - 1) / 2) * STEP;
  return LEFT_MARGIN + CARD_W / 2 + index * STEP - offset;
}

/// 1 inside the margins, fading to 0 once a card centre reaches the margin (half past it).
export function edgeFade(x, width) {
  const from = LEFT_MARGIN;
  const to = LEFT_MARGIN + CARD_W / 2;
  const t = Math.min(x - from, width - x - from) / (to - from);
  return Math.max(0, Math.min(1, t));
}

const pinned = (it) => it.fixed || it.mark === "jepit";

export function captureText(raw) {
  const t = String(raw).replace(/\s+/g, " ").trim();
  return t ? t.slice(0, MAX_TEXT) : null;
}

/// New cards go right after the pinned ones; the oldest loose cards fall off past MAX_LOOSE.
export function addItem(items, item) {
  const at = items.filter(pinned).length;
  let next = [...items.slice(0, at), item, ...items.slice(at)];
  const dropped = [];
  while (next.filter((i) => !pinned(i)).length > MAX_LOOSE) {
    const old = next.filter((i) => !pinned(i)).reduce((a, b) => (b.created < a.created ? b : a));
    dropped.push(old);
    next = next.filter((i) => i !== old);
  }
  return { items: next, dropped };
}

const NEXT = { none: "tandai", tandai: "jepit", jepit: "none" };

/// none → tandai → jepit → none. A new jepit moves to the front (after the fixed card);
/// an unpinned card moves to just after the remaining pins, so pins always lead the row.
export function cycleMark(items, id) {
  const it = items.find((i) => i.id === id);
  if (!it || it.fixed) return { items, limitHit: false };
  const mark = NEXT[it.mark];
  if (mark === "jepit" && items.filter((i) => !i.fixed && i.mark === "jepit").length >= MAX_PINS) {
    return { items, limitHit: true };
  }
  const moved = { ...it, mark };
  const rest = items.filter((i) => i !== it);
  if (mark === "tandai") return { items: items.map((i) => (i === it ? moved : i)), limitHit: false };
  const at = mark === "jepit" ? rest.filter((i) => i.fixed).length : rest.filter(pinned).length;
  return { items: [...rest.slice(0, at), moved, ...rest.slice(at)], limitHit: false };
}

export function visibleItems(items, filter) {
  switch (filter) {
    case "gambar": return items.filter((i) => !i.fixed && (i.kind === "image" || i.kind === "color"));
    case "teks": return items.filter((i) => !i.fixed && i.kind === "text");
    case "dijepit": return items.filter((i) => i.mark === "jepit");
    case "ditandai": return items.filter((i) => !i.fixed && i.mark === "tandai");
    default: return items;
  }
}

export function emptyText(filter) {
  if (filter === "dijepit") return "Belum ada yang dijepit.";
  if (filter === "ditandai") return "Belum ada yang ditandai.";
  return "Jemuran masih kosong. Salin sesuatu atau ambil screenshot.";
}

export function clockLabel(ms) {
  return new Date(ms).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}
