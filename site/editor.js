// Artboard editor: the brief becomes a small canvas the visitor can change, like a frame in Figma.
import { createHistory, addLayer, updateLayer, removeLayer, shortcutFor, MIN_SIZE } from "./board.js";
import { keys, toast, decorateRef, capture, cardOf, rigEl, state, scale } from "./demo.js";
import { classifyDrop } from "./drop.js";
import { captureText } from "./jemuran.js";

const board = document.getElementById("artboard");
const toolbar = document.getElementById("toolbar");
const snapshot = board.innerHTML;
const els = new Map(); // layer id -> element
let h = createHistory({ bounds: { w: 1, h: 1 }, layers: [] });
let nextId = 1, selected = null, editingId = null, tool = "v";
let freshId = null, freshState = null; // a text layer just made with T: its creation and first typing undo as one step

export const isEditing = () => editingId !== null;
const typingIn = (t) => t instanceof Element && !!t.closest('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]');
keys.isEditing = (e) => isEditing() || typingIn(e.target);

const sel = document.createElement("div");
sel.className = "sel";
sel.hidden = true;
sel.innerHTML = `<i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i><span class="dim"></span>`;

const layer = (id) => h.state.layers.find((l) => l.id === id);
const px = (n) => `${Math.round(n)}px`;

// ---- Build: measure the static brief, then pin every piece where it is ------
function build() {
  finishEdit();
  board.classList.remove("live");
  board.style.height = "";
  board.innerHTML = snapshot;
  board.querySelectorAll(".ref").forEach(decorateRef);
  els.clear();
  const br = board.getBoundingClientRect();
  const nodes = [...board.querySelectorAll(".layer, .palette")];
  const layers = nodes.map((el) => {
    const r = el.getBoundingClientRect();
    const id = nextId++;
    const kind = el.classList.contains("palette") ? "palette" : el.dataset.kind;
    const l = { id, kind, x: r.left - br.left, y: r.top - br.top, w: r.width, h: r.height, tpl: el.outerHTML };
    if (kind === "text") l.text = el.textContent;
    return l;
  });
  board.replaceChildren(sel);
  board.style.height = px(br.height);
  board.classList.add("live");
  h = createHistory({ bounds: { w: br.width, h: br.height }, layers });
  select(null);
  render();
}

function create(l) {
  let el;
  if (l.tpl) {
    const t = document.createElement("template");
    t.innerHTML = l.tpl;
    el = t.content.firstElementChild;
  } else {
    el = document.createElement(l.kind === "text" ? "p" : "div");
    el.className = `layer new-${l.kind}`;
    el.dataset.kind = l.kind;
    el.setAttribute("aria-label", { rect: "Persegi", image: "Gambar", frame: "Bingkai gambar" }[l.kind] ?? "Teks");
    if (l.kind === "frame") el.classList.add("ref");
  }
  el.dataset.id = l.id;
  if (l.kind !== "palette") el.tabIndex = 0;
  board.insertBefore(el, sel);
  els.set(l.id, el);
  return el;
}

function render(state = h.state) {
  const ids = new Set(state.layers.map((l) => l.id));
  for (const [id, el] of els) if (!ids.has(id)) { el.remove(); els.delete(id); }
  state.layers.forEach((l, i) => {
    const el = els.get(l.id) ?? create(l);
    el.style.left = px(l.x);
    el.style.top = px(l.y);
    el.style.width = px(l.w);
    el.style.height = l.kind === "text" ? "" : px(l.h);
    el.style.zIndex = i + 1;
    if (l.kind === "text") {
      if (editingId !== l.id && el.textContent !== l.text) el.textContent = l.text;
      el.style.color = l.color ?? "";
      l.h = el.offsetHeight; // text height follows its content
    }
    if (l.kind === "rect") el.style.background = l.fill;
    if (l.kind === "image") el.style.background = l.bg;
    if (l.kind === "frame") {
      el.style.background = l.src ? `url("${l.src}") center / cover` : l.fill ?? "";
      if (l.src) { el.dataset.src = l.src; el.classList.remove("new-frame"); decorateRef(el); }
    }
    el.classList.toggle("selected", l.id === selected);
  });
  placeSelection(state);
}

function placeSelection(state = h.state) {
  const l = state.layers.find((x) => x.id === selected);
  sel.hidden = !l || isEditing();
  if (!l) return;
  Object.assign(sel.style, { left: px(l.x), top: px(l.y), width: px(l.w), height: px(l.h) });
  sel.querySelector(".dim").textContent = `${Math.round(l.w)} × ${Math.round(l.h)}`;
}

function select(id) {
  selected = id !== null && layer(id) && layer(id).kind !== "palette" ? id : null;
  for (const [lid, el] of els) el.classList.toggle("selected", lid === selected);
  placeSelection();
}

function commit(next) {
  h.push(next);
  if (selected !== null && !layer(selected)) selected = null;
  render();
}

// ---- Text editing ------------------------------------------------------------
function startEdit(id) {
  finishEdit();
  const el = els.get(id);
  if (!el) return;
  select(id);
  editingId = id;
  el.contentEditable = "plaintext-only";
  if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
  el.classList.add("editing");
  el.focus();
  const r = document.createRange();
  r.selectNodeContents(el);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
  el.addEventListener("blur", finishEdit, { once: true });
  placeSelection();
}

function finishEdit() {
  if (editingId === null) return;
  const id = editingId, el = els.get(id);
  editingId = null;
  if (!el) return;
  el.contentEditable = "false";
  el.removeAttribute("contenteditable");
  el.classList.remove("editing");
  const text = el.textContent.trim();
  if (id === freshId) {
    freshId = null;
    if (h.state === freshState) {
      const made = layer(id);
      h.undo(); // drop the placeholder step, then record the finished layer once
      if (text) commit(addLayer(h.state, { ...made, text }));
      else render();
      return;
    }
    // Something else was committed while typing: treat it as an ordinary edit.
  }
  if (!text) commit(removeLayer(h.state, id));
  else if (text !== layer(id)?.text) commit(updateLayer(h.state, id, { text }));
  else render();
}

// ---- Pointer: select, move, resize, create ------------------------------------
const point = (e) => {
  const r = board.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

function track(e, onMove, onUp) {
  board.setPointerCapture(e.pointerId);
  const move = (ev) => onMove(point(ev));
  const up = () => {
    board.removeEventListener("pointermove", move);
    board.removeEventListener("pointerup", up);
    board.removeEventListener("pointercancel", up);
    onUp();
  };
  board.addEventListener("pointermove", move);
  board.addEventListener("pointerup", up);
  board.addEventListener("pointercancel", up);
}

function drag(e, corner) {
  const start = h.state, l0 = layer(selected), p0 = point(e);
  let next = null;
  track(e, (p) => {
    const dx = p.x - p0.x, dy = p.y - p0.y;
    let { x, y, w, h: hh } = l0;
    if (!corner) { x += dx; y += dy; } else {
      if (corner.includes("e")) w += dx;
      if (corner.includes("s")) hh += dy;
      if (corner.includes("w")) { w -= dx; x = l0.x + l0.w - Math.max(MIN_SIZE, w); }
      if (corner.includes("n")) { hh -= dy; y = l0.y + l0.h - Math.max(MIN_SIZE, hh); }
    }
    next = updateLayer(start, l0.id, { x, y, w, h: hh });
    render(next);
  }, () => (next ? commit(next) : render()));
}

const NEW = {
  r: { kind: "rect", fill: "#F6B26B", w: 140, h: 100 },
  f: { kind: "frame", w: 160, h: 200 },
};

function drawNew(e, t) {
  const p0 = point(e), base = NEW[t], start = h.state, id = nextId++;
  let next = null;
  track(e, (p) => {
    const x = Math.min(p.x, p0.x), y = Math.min(p.y, p0.y);
    next = addLayer(start, { ...base, id, x, y, w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) });
    render(next);
  }, () => {
    const l = next?.layers.find((x) => x.id === id);
    const small = !l || l.w < 16 || l.h < 16;
    commit(small ? addLayer(start, { ...base, id, x: p0.x - base.w / 2, y: p0.y - base.h / 2 }) : next);
    select(id);
    setTool("v");
  });
}

function newText(p) {
  const id = nextId++;
  commit(addLayer(h.state, { id, kind: "text", text: "Teks baru", x: p.x, y: p.y - 12, w: 240, h: 26 }));
  setTool("v");
  freshId = id;
  freshState = h.state;
  startEdit(id);
}

board.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !(e.target instanceof Element)) return;
  if (e.target.closest("button")) return; // palette swatches and "Salin gambar" keep their own job
  const handle = e.target.closest(".sel i");
  if (handle) { e.preventDefault(); drag(e, handle.dataset.h); return; }
  if (tool === "t") { e.preventDefault(); newText(point(e)); return; }
  if (tool === "r" || tool === "f") { e.preventDefault(); drawNew(e, tool); return; }
  const el = e.target.closest(".layer");
  if (!el) { finishEdit(); select(null); return; }
  const id = Number(el.dataset.id), l = layer(id);
  if (!l || l.kind === "palette" || editingId === id) return;
  // Text stays selectable for ⌘C until it is selected; touch needs a tap first so the page still scrolls.
  if (selected !== id && (l.kind === "text" || e.pointerType === "touch")) return;
  e.preventDefault();
  finishEdit();
  select(id);
  drag(e, null);
});

board.addEventListener("click", (e) => {
  const el = e.target instanceof Element && e.target.closest(".layer");
  if (!el || tool !== "v" || e.target.closest("button")) return;
  const id = Number(el.dataset.id);
  if (editingId !== id && String(getSelection()).length === 0) select(id);
});

board.addEventListener("dblclick", (e) => {
  const el = e.target instanceof Element && e.target.closest('.layer[data-kind="text"]');
  if (el) startEdit(Number(el.dataset.id));
});

board.addEventListener("focusin", (e) => {
  const el = e.target.closest?.(".layer");
  if (el && !isEditing()) select(Number(el.dataset.id));
});

document.addEventListener("pointerdown", (e) => {
  if (e.target instanceof Element && !e.target.closest("#artboard, #toolbar, #stage, .palette")) select(null);
});

// The palette recolours the selected layer; with nothing selected it still hangs the colour on the rope.
document.addEventListener("click", (e) => {
  const sw = e.target instanceof Element && e.target.closest(".sw");
  const l = sw && selected !== null && layer(selected);
  if (!l || !["rect", "text", "frame"].includes(l.kind)) return;
  e.stopImmediatePropagation();
  commit(updateLayer(h.state, l.id, l.kind === "text" ? { color: sw.dataset.hex } : { fill: sw.dataset.hex }));
}, true);

// ---- Keyboard --------------------------------------------------------------------
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (isEditing()) els.get(editingId)?.blur();
    else select(null);
    return;
  }
  const focused = selected !== null && document.activeElement === els.get(selected);
  if (e.key === "Enter" && !isEditing() && focused && layer(selected).kind === "text") {
    e.preventDefault();
    startEdit(selected);
    return;
  }
  if (focused && !isEditing() && e.key.startsWith("Arrow")) {
    e.preventDefault();
    const d = e.shiftKey ? 10 : 1, l = layer(selected);
    const delta = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    commit(updateLayer(h.state, l.id, { x: l.x + delta[0], y: l.y + delta[1] }));
    return;
  }
  const act = shortcutFor(e, isEditing() || typingIn(e.target));
  if (!act || act === "toggle") return;
  if (act === "undo" || act === "redo") {
    if (act === "undo" ? h.canUndo : h.canRedo) {
      e.preventDefault();
      h[act]();
      if (selected !== null && !layer(selected)) selected = null;
      render();
    }
    return;
  }
  if (act === "delete") {
    if (selected !== null) {
      e.preventDefault();
      commit(removeLayer(h.state, selected));
    }
    return;
  }
  if (!e.repeat && innerWidth >= 720) setTool(act.slice(5));
});

// ---- Toolbar ---------------------------------------------------------------------
const ICON = {
  v: '<path d="M5 3l12 7-5.5 1.5L9 17z" fill="currentColor"/>',
  t: '<path d="M4 5h12M10 5v11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  r: '<rect x="4" y="5" width="12" height="10" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/>',
  f: '<path d="M6 3v14M14 3v14M3 6h14M3 14h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
};
const TOOLS = [["v", "Pilih"], ["t", "Teks"], ["r", "Persegi"], ["f", "Bingkai gambar"]];
toolbar.innerHTML =
  TOOLS.map(([k, name]) => `<button type="button" data-tool="${k}" aria-pressed="false" title="${name} (${k.toUpperCase()})" aria-label="${name}" aria-keyshortcuts="${k}"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">${ICON[k]}</svg></button>`).join("") +
  `<span class="tb-sep" aria-hidden="true"></span><button type="button" class="tb-reset">Atur ulang artboard</button>`;
toolbar.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.tool) setTool(b.dataset.tool);
  else { build(); toast("Artboard kembali seperti semula"); }
});
function setTool(t) {
  tool = t;
  board.dataset.tool = t;
  toolbar.querySelectorAll("[data-tool]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tool === t));
  if (t !== "v") select(null);
}

let boardInView = false;
new IntersectionObserver(([en]) => { boardInView = en.isIntersecting; showToolbar(); }, { threshold: 0.15 }).observe(board);
function showToolbar() { toolbar.hidden = !(boardInView && innerWidth >= 720); }

// ---- Placing things from outside (cards from the rope, files, dropped text) -------
/// Adds `content` ({ kind: "text"|"image"|"color", value, src? }) as a layer centred on the point.
export function placeOnBoard(content, clientX, clientY) {
  const r = board.getBoundingClientRect();
  const p = clientX == null ? { x: r.width / 2, y: r.height / 2 } : { x: clientX - r.left, y: clientY - r.top };
  const id = nextId++;
  const base =
    content.kind === "text" ? { kind: "text", text: content.value.slice(0, 500), w: 240, h: 26 } :
    content.kind === "color" ? { kind: "rect", fill: content.value, w: 120, h: 90 } :
    { kind: "image", bg: content.value, src: content.src, w: 200, h: 150 };
  commit(addLayer(h.state, { ...base, id, x: p.x - base.w / 2, y: p.y - base.h / 2 }));
  select(id);
  return id;
}

/// Fills a frame layer with an image; returns false when `el` is not a frame.
export function fillFrame(el, src) {
  const id = Number(el?.closest?.('.layer[data-kind="frame"]')?.dataset.id);
  if (!id || !layer(id)) return false;
  commit(updateLayer(h.state, id, { src }));
  return true;
}

export const layers = () => h.state.layers;

// Re-measure on resize only while nothing has been changed; edits keep their positions.
let resizeTimer = 0;
addEventListener("resize", () => {
  showToolbar();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (!h.canUndo && !h.canRedo && !isEditing()) build(); }, 150);
});

// ---- Cards from the rope onto the artboard -------------------------------------
const overBoard = (x, y) => {
  const r = board.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

document.addEventListener("stiq:paste-card", (e) => {
  placeOnBoard(e.detail);
  board.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  toast("Ditempel ke artboard");
});

rigEl.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.pointerType === "touch" || !(e.target instanceof Element) || e.target.closest("button, a")) return;
  const card = e.target.closest(".card");
  const item = card && cardOf(Number(card.closest(".hang").dataset.id));
  if (!item || item.kind === "download") return;
  e.preventDefault(); // no text selection sweeping across the page while a card is dragged
  const x0 = e.clientX, y0 = e.clientY, r = card.getBoundingClientRect();
  let ghost = null;
  const move = (ev) => {
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
    if (!ghost) {
      ghost = card.cloneNode(true);
      ghost.classList.add("drag-ghost");
      ghost.removeAttribute("tabindex");
      Object.assign(ghost.style, { width: px(r.width), height: px(r.height) });
      document.body.append(ghost);
      document.dispatchEvent(new CustomEvent("stiq:card-drag", { detail: item }));
    }
    ghost.style.translate = `${ev.clientX - (x0 - r.left)}px ${ev.clientY - (y0 - r.top)}px`;
    board.classList.toggle("drop-target", overBoard(ev.clientX, ev.clientY));
  };
  const up = (ev) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", up);
    board.classList.remove("drop-target");
    if (!ghost) return;
    ghost.remove();
    if (ev.type !== "pointerup") return;
    // The click that ends a drag must not also act on the card.
    addEventListener("click", (c) => c.stopPropagation(), { capture: true, once: true });
    if (overBoard(ev.clientX, ev.clientY)) placeOnBoard(item, ev.clientX, ev.clientY);
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
});

// ---- Files and text dragged in from outside the page --------------------------------
const kindOf = (dt) => classifyDrop([...dt.types], [...dt.items].filter((i) => i.kind === "file"));
const overRope = (y) => state.open && y < rigEl.getBoundingClientRect().top + 180 * scale();

function dropTarget(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (el?.closest('#artboard .layer[data-kind="frame"]')) return "frame";
  if (overBoard(e.clientX, e.clientY)) return "board";
  if (overRope(e.clientY)) return "rope";
  return null;
}

function clearDropState() {
  rigEl.classList.remove("dropping");
  board.classList.remove("drop-target");
}

document.addEventListener("dragover", (e) => {
  const kind = kindOf(e.dataTransfer);
  if (kind === "none") return;
  e.preventDefault(); // never let the browser open a dropped file in place of the page
  // A rejected file still accepts the drop over a target, so the drop handler can say why.
  const t = dropTarget(e);
  e.dataTransfer.dropEffect = t ? "copy" : "none";
  rigEl.classList.toggle("dropping", t === "rope");
  board.classList.toggle("drop-target", t === "board" || t === "frame");
});
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) clearDropState(); });

document.addEventListener("drop", (e) => {
  const kind = kindOf(e.dataTransfer);
  if (kind === "none") return;
  e.preventDefault();
  clearDropState();
  const t = dropTarget(e);
  if (!t) return;
  if (kind === "reject") { toast("Hanya gambar atau teks"); return; }
  let content;
  if (kind === "image") {
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
    const src = URL.createObjectURL(file);
    // Revoked once its card has left the rope and no layer on the board still shows it.
    const revoke = () => { if (!layers().some((l) => l.src === src)) URL.revokeObjectURL(src); };
    content = { kind: "image", value: `url("${src}") center / cover`, src, label: file.name, revoke };
    if (t === "frame") { fillFrame(document.elementFromPoint(e.clientX, e.clientY), src); return; }
  } else {
    const value = captureText(e.dataTransfer.getData("text/plain"));
    if (!value) return;
    content = { kind: "text", value };
  }
  if (t === "rope") capture(content);
  else placeOnBoard(content, e.clientX, e.clientY);
});

setTool("v");
build();
