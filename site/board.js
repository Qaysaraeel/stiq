// Artboard model for the website demo: layers, history, and keyboard shortcuts. No DOM here.

export const MIN_SIZE = 8;
const MAX_HISTORY = 50;

/// Keeps a layer at least MIN_SIZE and fully inside the artboard.
export function clampRect(r, bounds) {
  const w = Math.min(Math.max(MIN_SIZE, r.w), bounds.w);
  const h = Math.min(Math.max(MIN_SIZE, r.h), bounds.h);
  const x = Math.min(Math.max(0, r.x), bounds.w - w);
  const y = Math.min(Math.max(0, r.y), bounds.h - h);
  return { ...r, x, y, w, h };
}

export function createHistory(initial) {
  const stack = [initial];
  let at = 0;
  return {
    get state() { return stack[at]; },
    get canUndo() { return at > 0; },
    get canRedo() { return at < stack.length - 1; },
    push(next) {
      stack.splice(at + 1, Infinity, next);
      if (stack.length > MAX_HISTORY + 1) stack.shift();
      at = stack.length - 1;
    },
    undo() { if (at > 0) at--; },
    redo() { if (at < stack.length - 1) at++; },
    reset(next) { stack.splice(0, Infinity, next); at = 0; },
  };
}

const fit = (state, layer) => (state.bounds ? clampRect(layer, state.bounds) : layer);

export function addLayer(state, layer) {
  return { ...state, layers: [...state.layers, fit(state, layer)] };
}

export function updateLayer(state, id, patch) {
  return { ...state, layers: state.layers.map((l) => (l.id === id ? fit(state, { ...l, ...patch }) : l)) };
}

export function removeLayer(state, id) {
  return { ...state, layers: state.layers.filter((l) => l.id !== id) };
}

/// What a key press means on the artboard. Nothing while a text layer is being typed in,
/// so Backspace, ⌘Z and ⌥Space act on the text instead.
export function shortcutFor(e, editing) {
  if (editing) return null;
  const k = e.key.toLowerCase();
  if (e.metaKey && k === "z") return e.shiftKey ? "redo" : "undo";
  if (e.altKey && e.code === "Space" && !e.metaKey) return "toggle";
  if (e.metaKey || e.altKey) return null;
  if (k === "backspace" || k === "delete") return "delete";
  if (["v", "t", "r", "f"].includes(k)) return `tool-${k}`;
  return null;
}
