// The live clothesline: a web copy of the app's jemuran, driven by what the visitor copies on this page.
import {
  ROPE_TOP, SAG, CARD_W, PEG_COLOR, PEG_LABEL,
  ropeY, ropePath, cardX, edgeFade, maxOffset,
  addItem, captureText, visibleItems, clockLabel,
  cycleMark, emptyText, FILTERS, LEFT_MARGIN,
} from "./jemuran.js";

export const DOWNLOAD_URL = "https://github.com/Qaysaraeel/stiq/releases/latest/download/Stiq.dmg";

const K = 260, C = 20, BOUNCE_V = 160, FOLD = 140, PEEK_MS = 2600;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const stage = document.getElementById("stage");

// ---- DOM -------------------------------------------------------------------
stage.innerHTML = `
  <div class="rig">
    <svg class="rope" aria-hidden="true"><path class="rope-halo"/><path class="rope-line"/></svg>
    <span class="rope-end"></span><span class="rope-end"></span>
    <div class="cards" role="list" aria-label="Kartu di jemuran"></div>
    <button class="pill" type="button" aria-expanded="false" aria-label="Buka atau tutup jemuran (⌥Space)">
      <span class="pill-thumb"><img src="icon.png" alt=""></span>
      <span class="pill-text">Salin apa saja di halaman ini</span>
    </button>
  </div>
  <p class="sr-only" aria-live="polite"></p>`;
const rig = stage.querySelector(".rig");
const rope = stage.querySelector(".rope");
const [endL, endR] = stage.querySelectorAll(".rope-end");
const cardsEl = stage.querySelector(".cards");
const pill = stage.querySelector(".pill");
const pillThumb = pill.querySelector(".pill-thumb");
const pillText = pill.querySelector(".pill-text");
const live = stage.querySelector(".sr-only");

// ---- State -----------------------------------------------------------------
export const state = { items: [], filter: "semua", offset: 0, open: false };
let W = 1000, S = 1, nextId = 1;
const sag = { x: 0, v: 0, t: 0 };
const views = new Map(); // id -> { el, swing, peg, x, d, dying }
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

/// Rope dip on a capture; capped so a burst of captures does not whip the line.
const bounce = () => { sag.v = Math.min(sag.v + BOUNCE_V, BOUNCE_V * 1.5); };
const spring = (v) => ({ x: v, v: 0, t: v });
function step(o, h) {
  o.v += (-K * (o.x - o.t) - C * o.v) * h;
  o.x += o.v * h;
  if (Math.abs(o.x - o.t) < 0.05 && Math.abs(o.v) < 0.05) { o.x = o.t; o.v = 0; return false; }
  return true;
}

// ---- Cards -----------------------------------------------------------------
function cardBody(item) {
  if (item.kind === "download") {
    const a = document.createElement("a");
    a.className = "card dl";
    a.href = DOWNLOAD_URL;
    a.innerHTML = `<img src="icon.png" alt=""><span><b>Unduh untuk Mac</b><small>Gratis · macOS 13+</small></span>`;
    return a;
  }
  const c = document.createElement("div");
  c.className = "card";
  c.tabIndex = 0;
  if (item.kind === "text") {
    const p = document.createElement("p");
    p.className = "card-text";
    p.textContent = item.value;
    if (item.step) {
      const n = document.createElement("b");
      n.textContent = item.step;
      p.prepend(n);
    }
    c.append(p);
    c.setAttribute("aria-label", item.step ? `Langkah pasang ${item.step}: ${item.value}` : `Teks: ${item.value}`);
  } else {
    const f = document.createElement("div");
    f.className = "fill";
    f.style.background = item.value;
    c.append(f);
    c.setAttribute("aria-label", item.kind === "color" ? `Warna ${item.value}` : `Gambar ${item.label ?? ""}`);
    if (item.credit) c.title = item.credit;
  }
  const chip = document.createElement("span");
  chip.className = "time";
  chip.textContent = clockLabel(item.created);
  const actions = document.createElement("div");
  actions.className = "actions";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Salin";
  copy.addEventListener("click", (e) => { e.stopPropagation(); copyItem(item, c); });
  actions.append(copy);
  c.append(chip, actions);
  return c;
}

function makeView(item) {
  const el = document.createElement("div");
  el.className = "hang";
  el.setAttribute("role", "listitem");
  el.dataset.id = item.id;
  const swing = document.createElement("div");
  swing.className = "swing";
  const peg = document.createElement("button");
  peg.type = "button";
  peg.className = "peg";
  peg.dataset.id = item.id;
  swing.append(peg, cardBody(item));
  el.append(swing);
  cardsEl.append(el);
  return { el, swing, peg, x: spring(W / 2), d: spring(-170), dying: false };
}

function paintPeg(view, item) {
  const wide = item.mark !== "none";
  view.peg.style.background = PEG_COLOR[item.mark];
  view.peg.classList.toggle("wide", wide);
  view.peg.setAttribute("aria-label", item.fixed ? "Kartu unduhan, selalu dijepit" : PEG_LABEL[item.mark]);
  view.peg.title = view.peg.getAttribute("aria-label");
  view.peg.disabled = !!item.fixed;
}

export function swingCard(id) {
  const v = views.get(id);
  if (!v || reduce) return;
  v.swing.classList.remove("go");
  void v.swing.offsetWidth;
  v.swing.classList.add("go");
}

/// Brings the DOM in line with `state`: new views drop in, gone ones fly off, the rest glide to place.
export function sync() {
  const shown = visibleItems(state.items, state.filter);
  const ids = new Set(shown.map((i) => i.id));
  for (const [id, v] of views) {
    if (!ids.has(id) && !v.dying) { v.dying = true; v.d.t = -200; }
  }
  state.offset = Math.min(state.offset, maxOffset(shown.length, W));
  shown.forEach((item, i) => {
    let v = views.get(item.id);
    if (!v || v.dying) {
      if (v) v.el.remove();
      v = makeView(item);
      views.set(item.id, v);
      v.x.x = cardX(i, shown.length, W, state.offset);
      swingCard(item.id);
    }
    paintPeg(v, item);
    v.x.t = cardX(i, shown.length, W, state.offset);
    v.d.t = state.open ? 0 : -160 - i * 6;
    v.el.style.zIndex = shown.length - i;
  });
  // Keep DOM order = visual order, so keyboard and screen readers read left to right.
  const order = shown.map((i) => views.get(i.id).el);
  if (order.some((el, i) => cardsEl.children[i] !== el)) order.forEach((el) => cardsEl.append(el));
  listeners.forEach((fn) => fn(shown));
  kick();
}

// ---- Animation loop --------------------------------------------------------
let raf = 0, last = 0;
function kick() {
  if (reduce) { settle(); return; }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}
function settle() {
  for (const o of [sag, ...[...views.values()].flatMap((v) => [v.x, v.d])]) { o.x = o.t; o.v = 0; }
  render();
}
function tick(now) {
  const dt = Math.min(0.034, (now - last) / 1000);
  last = now;
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  let moving = false;
  for (let k = 0; k < n; k++) {
    moving = step(sag, h);
    for (const v of views.values()) { moving = step(v.x, h) || moving; moving = step(v.d, h) || moving; }
  }
  render();
  raf = moving ? requestAnimationFrame(tick) : 0;
}
function render() {
  const d = ropePath(W, sag.x);
  rope.querySelectorAll("path").forEach((p) => p.setAttribute("d", d));
  for (const [id, v] of views) {
    if (v.dying && v.d.x === v.d.t) { v.el.remove(); views.delete(id); continue; }
    const y = ropeY(v.x.x, W, sag.x) - 12 + v.d.x;
    v.el.style.transform = `translate(${v.x.x - CARD_W / 2}px, ${y}px)`;
    const fall = Math.max(0, Math.min(1, 1 + v.d.x / 140));
    v.el.style.opacity = fall * edgeFade(v.x.x, W);
    v.el.inert = !state.open || fall < 0.5;
  }
}
export const kickRender = kick;

// ---- Open / close ----------------------------------------------------------

export function setOpen(open) {
  state.open = open;
  pill.classList.toggle("open", open);
  pill.setAttribute("aria-expanded", open);
  rope.style.opacity = open ? 1 : 0;
  stage.classList.toggle("open", open);
  sag.t = open ? SAG : 0;
  sync();
}

let peekTimer = 0;
function peek() {
  clearTimeout(peekTimer);
  if (scrollY >= FOLD) peekTimer = setTimeout(() => scrollY >= FOLD && setOpen(false), PEEK_MS);
}
let wasTop = scrollY < FOLD;
addEventListener("scroll", () => {
  const top = scrollY < FOLD;
  if (top !== wasTop) setOpen(top);
  wasTop = top;
}, { passive: true });
pill.addEventListener("click", () => setOpen(!state.open));

const typing = (t) => t instanceof Element && (t.isContentEditable || t.closest("input, textarea, select"));
/// Replaced by the artboard editor so ⌥Space never fires while a text layer is being edited.
export const keys = { isEditing: (e) => typing(e.target) };
addEventListener("keydown", (e) => {
  if (e.altKey && e.code === "Space" && !e.metaKey && !e.ctrlKey && !keys.isEditing(e)) {
    e.preventDefault();
    setOpen(!state.open);
  }
});

// ---- Capture ---------------------------------------------------------------
const toastEl = document.getElementById("toast");
let toastTimer = 0;
export function toast(text, ms = 2500) {
  toastEl.textContent = text;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
}

function showInPill(item) {
  pillThumb.replaceChildren();
  pillThumb.style.background = item.kind === "text" ? "" : item.value;
  pillThumb.classList.toggle("text", item.kind === "text");
  if (item.kind === "text") pillThumb.textContent = "“";
  pillText.textContent =
    item.kind === "text" ? `“${item.value}”` : item.kind === "color" ? `Warna ${item.value}` : `${item.label === "Screenshot" ? "Screenshot" : "Gambar"} ${item.label === "Screenshot" ? "" : item.label ?? ""}`.trim();
  if (!reduce) { pill.classList.remove("ping"); void pill.offsetWidth; pill.classList.add("ping"); }
}

/// Hangs a new card. `content` is { kind: "text"|"image"|"color", value, label? }.
export function capture(content) {
  const item = { ...content, id: nextId++, created: Date.now(), mark: "none" };
  const { items, dropped } = addItem(state.items, item);
  state.items = items;
  dropped.forEach((d) => d.revoke?.());
  state.offset = 0;
  if (!state.open) setOpen(true);
  sync();
  bounce();
  kick();
  showInPill(item);
  live.textContent = `Tergantung di jemuran: ${item.kind === "text" ? item.value.slice(0, 80) : pillText.textContent}`;
  peek();
  return item;
}

async function copyItem(item, cardEl) {
  try {
    if (item.kind === "image" && item.src) {
      let blob = await (await fetch(item.src)).blob();
      if (blob.type !== "image/png") {
        // Browsers only put PNG images on the clipboard.
        const bmp = await createImageBitmap(blob);
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        c.getContext("2d").drawImage(bmp, 0, 0);
        blob = await c.convertToBlob({ type: "image/png" });
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    } else {
      await navigator.clipboard.writeText(item.kind === "image" ? item.label ?? "" : item.value);
    }
    const done = document.createElement("div");
    done.className = "copied";
    done.textContent = "Disalin";
    cardEl.append(done);
    setTimeout(() => done.remove(), 900);
  } catch {
    toast("Browser tidak mengizinkan menyalin di sini");
  }
}

document.addEventListener("copy", (e) => {
  if (e.target instanceof Element && e.target.closest("#stage")) return;
  const text = captureText(String(getSelection()));
  if (text) capture({ kind: "text", value: text });
});

// ---- Layout ----------------------------------------------------------------
function size() {
  S = innerWidth < 720 ? 0.6 : 1;
  // The rope starts past the header chips in the corners, so the filter tag never sits under the logo.
  const gutter = innerWidth < 720 ? 48 : 124;
  W = Math.min(innerWidth - 2 * gutter, 1600) / S;
  rig.style.width = `${W}px`;
  rig.style.marginLeft = `${-W / 2}px`;
  rig.style.scale = S;
  rope.setAttribute("width", W);
  rope.setAttribute("height", 320);
  endL.style.left = "-3px";
  endR.style.left = `${W - 7}px`;
  endL.style.top = endR.style.top = `${ROPE_TOP - 9}px`;
  sync();
  settleX();
}
function settleX() { for (const v of views.values()) { v.x.x = v.x.t; v.x.v = 0; } render(); }
export const width = () => W;
export const scale = () => S;
addEventListener("resize", size);

// ---- Pegs: none → tandai → jepit → none, max 3 jepit -------------------------
cardsEl.addEventListener("click", (e) => {
  const peg = e.target.closest(".peg");
  if (!peg || peg.disabled) return;
  const id = Number(peg.dataset.id);
  const { items, limitHit } = cycleMark(state.items, id);
  if (limitHit) { toast("Maksimal 3 jepit"); return; }
  state.items = items;
  sync();
  peg.focus(); // re-ordering the cards moves this node, which drops keyboard focus
  swingCard(id);
});

// ---- Filter: a tag clipped to the left end of the rope ----------------------
const PEG_X = 44;
const filterEl = document.createElement("div");
filterEl.className = "filter-peg";
filterEl.innerHTML = `
  <button type="button" class="filter-tag" aria-haspopup="menu" aria-expanded="false">
    <span class="filter-clip" aria-hidden="true"></span><span class="filter-label">Semua</span>
    <svg width="8" height="5" viewBox="0 0 8 5" aria-hidden="true"><path d="M1 1l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
  </button>
  <div class="menu" role="menu" hidden></div>`;
rig.append(filterEl);
const tag = filterEl.querySelector(".filter-tag");
const menu = filterEl.querySelector(".menu");
const emptyEl = document.createElement("p");
emptyEl.className = "empty";
emptyEl.hidden = true;
rig.append(emptyEl);

function renderMenu() {
  menu.replaceChildren(...FILTERS.map((f) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", f.value === state.filter);
    b.textContent = f.label;
    b.addEventListener("click", () => { setFilter(f.value); showMenu(false); tag.focus(); });
    return b;
  }));
}
function showMenu(open) {
  menu.hidden = !open;
  tag.setAttribute("aria-expanded", open);
  if (open) { renderMenu(); menu.querySelector('[aria-checked="true"]').focus(); }
}
function setFilter(f) {
  state.filter = f;
  state.offset = 0;
  const label = FILTERS.find((x) => x.value === f).label;
  filterEl.querySelector(".filter-label").textContent = label;
  tag.classList.toggle("active", f !== "semua");
  tag.setAttribute("aria-label", `Filter: ${label}`);
  sync();
}
tag.addEventListener("click", () => showMenu(menu.hidden));
filterEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { showMenu(false); tag.focus(); }
  if (!menu.hidden && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    const all = [...menu.children], i = all.indexOf(document.activeElement);
    all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length].focus();
  }
});
document.addEventListener("pointerdown", (e) => { if (!filterEl.contains(e.target)) showMenu(false); });
setFilter("semua");

function placeFilter() {
  filterEl.style.left = `${PEG_X}px`;
  filterEl.style.top = `${ropeY(PEG_X, W) - 12}px`;
  emptyEl.style.left = `${W / 2}px`;
  emptyEl.style.top = `${ropeY(W / 2, W) + 18}px`;
}
onChange((shown) => {
  placeFilter();
  emptyEl.hidden = shown.length > 0 || !state.open;
  emptyEl.textContent = emptyText(state.filter);
  filterEl.classList.toggle("shown", state.open);
  filterEl.inert = !state.open;
});

// ---- Sideways scroll: two fingers on the trackpad, or one on a touch screen --
function scrollRow(delta) {
  const shown = visibleItems(state.items, state.filter);
  const max = maxOffset(shown.length, W);
  const next = Math.max(0, Math.min(max, state.offset + delta));
  if (next === state.offset) return false; // at either end the wheel scrolls the page again
  state.offset = next;
  shown.forEach((item, i) => {
    const v = views.get(item.id);
    if (v) { v.x.t = v.x.x = cardX(i, shown.length, W, state.offset); v.x.v = 0; }
  });
  render();
  return true;
}
addEventListener("wheel", (e) => {
  if (!state.open) return;
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (scrollRow(d)) e.preventDefault();
}, { passive: false });
let touchX = null;
cardsEl.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") touchX = e.clientX; });
cardsEl.addEventListener("pointermove", (e) => {
  if (touchX === null) return;
  scrollRow((touchX - e.clientX) / S);
  touchX = e.clientX;
});
addEventListener("pointerup", () => { touchX = null; });
addEventListener("pointercancel", () => { touchX = null; });
// Tabbing onto a card outside the row brings it into view.
cardsEl.addEventListener("focusin", (e) => {
  const id = Number(e.target.closest(".hang")?.dataset.id);
  const shown = visibleItems(state.items, state.filter);
  const i = shown.findIndex((item) => item.id === id);
  if (i < 0) return;
  const x = cardX(i, shown.length, W, state.offset);
  const min = LEFT_MARGIN + CARD_W / 2;
  if (x < min) scrollRow(x - min);
  else if (x > W - min) scrollRow(x - (W - min));
});

// ---- Preview cards hung on load: install steps first, then captures -----------
const photo = (file, label, credit) => ({ kind: "image", value: `url("img/${file}.webp") center / cover`, src: `img/${file}.webp`, label, credit });
const text = (value, step) => ({ kind: "text", value, step });
const color = (value) => ({ kind: "color", value });
const PREVIEW = [
  text("Buka Stiq.dmg", 1),
  text("Diblokir? Privacy & Security, lalu Open Anyway", 2),
  photo("install-blocked-dmg", "Peringatan macOS: Stiq.dmg Tidak Dibuka"),
  text("Seret Stiq ke Applications", 3),
  text("Buka Stiq, macOS memblokir lagi", 4),
  text("Klik Open Anyway sekali lagi", 5),
  text("Ikuti onboarding, lalu tekan ⌥Space", 6),
  photo("kafe-hangat", "kafe hangat", "Foto: Henry Williams di Unsplash"),
  text("Kami ingin terasa hangat, jujur, dan lokal."),
  color("#C2410C"),
  photo("kafe-kisi", "kafe berkisi kayu", "Foto: Iván Antonio di Unsplash"),
  text("Logo harus terbaca di gelas kertas 8 oz."),
  color("#3B2416"),
  photo("kafe-terang", "kafe terang", "Foto: jerry chen di Unsplash"),
  text("Warna senja boleh berani."),
];

// ---- Opening: notch, pill widens, rope drops, the download card lands -------
const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
size();
(async () => {
  await wait(250);
  setOpen(scrollY < FOLD);
  await wait(450);
  const now = Date.now();
  state.items = [
    { id: 0, kind: "download", value: "", fixed: true, mark: "jepit", created: now },
    // Earlier cards count as newer, so the install steps are the last to fall off the rope.
    ...PREVIEW.map((c, i) => ({ ...c, id: nextId++, mark: "none", created: now - i * 1000 })),
    ...state.items,
  ];
  sync();
  bounce();
  kick();
})();
