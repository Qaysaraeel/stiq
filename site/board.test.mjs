import { test } from "node:test"; import assert from "node:assert/strict"; import * as B from "./board.js";
const k = (key, o = {}) => ({ key, code: o.code ?? "", metaKey: !!o.meta, shiftKey: !!o.shift, altKey: !!o.alt });
test("clamp_rect_min_size_and_inside", () => {
  assert.deepEqual(B.clampRect({ x: -20, y: 5, w: -4, h: 3 }, { w: 100, h: 100 }), { x: 0, y: 5, w: 8, h: 8 });
  assert.deepEqual(B.clampRect({ x: 95, y: 0, w: 20, h: 20 }, { w: 100, h: 100 }), { x: 80, y: 0, w: 20, h: 20 });
});
test("history undo redo", () => {
  const h = B.createHistory({ layers: [] }); h.push(B.addLayer(h.state, { id: 1, kind: "rect", x: 0, y: 0, w: 10, h: 10 }));
  assert.equal(h.state.layers.length, 1); h.undo(); assert.equal(h.state.layers.length, 0); h.redo(); assert.equal(h.state.layers.length, 1);
});
test("shortcuts_ignored_while_editing_text", () => {
  for (const e of [k("Backspace"), k("z", { meta: true }), k(" ", { alt: true, code: "Space" }), k("t")]) assert.equal(B.shortcutFor(e, true), null);
  assert.equal(B.shortcutFor(k("Backspace"), false), "delete"); assert.equal(B.shortcutFor(k("z", { meta: true, shift: true }), false), "redo");
  assert.equal(B.shortcutFor(k(" ", { alt: true, code: "Space" }), false), "toggle"); assert.equal(B.shortcutFor(k("r"), false), "tool-r");
});
