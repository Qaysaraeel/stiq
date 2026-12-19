import { test } from "node:test";
import assert from "node:assert/strict";
import * as J from "./jemuran.js";
const it = (id, mark = "none", kind = "text") => ({ id, kind, value: "v" + id, created: id, mark });
const D = { ...it(0, "jepit"), fixed: true };

test("rope geometry matches the app", () => {
  assert.equal(J.ropeY(0, 1000), 34); assert.equal(J.ropeY(500, 1000), 144);
  assert.equal(J.ropePath(1000), "M 0 34 Q 500 254 1000 34");
  assert.equal(J.maxOffset(3, 1000), 0); assert.equal(J.cardX(0, 1, 1000, 0), 500);
});
test("capture_text_trims_and_caps", () => {
  assert.equal(J.captureText("  a \n\n b "), "a b"); assert.equal(J.captureText("   "), null);
  assert.equal(J.captureText("x".repeat(5000)).length, 2000);
});
test("new card goes right after pinned cards", () => {
  const { items } = J.addItem([D, it(1, "jepit"), it(2)], it(3));
  assert.deepEqual(items.map((i) => i.id), [0, 1, 3, 2]);
});
test("only loose cards count toward the cap", () => {
  let items = [D, it(1, "jepit")]; for (let i = 2; i <= 30; i++) items = J.addItem(items, it(i)).items;
  assert.equal(items.filter((i) => i.mark !== "jepit").length, 24); assert.ok(items.some((i) => i.id === 0));
  assert.ok(!items.some((i) => i.id === 2));
});
test("mark cycles and the fourth pin is refused", () => {
  let items = [D, it(1, "jepit"), it(2, "jepit"), it(3, "jepit"), it(4, "tandai")];
  const r = J.cycleMark(items, 4); assert.equal(r.limitHit, true); assert.equal(r.items, items);
  assert.equal(J.cycleMark(items, 1).items.find((i) => i.id === 1).mark, "none");
  assert.equal(J.cycleMark(items, 0).items.find((i) => i.id === 0).mark, "jepit");
  const p = J.cycleMark([D, it(1), it(2, "tandai")], 2).items; assert.deepEqual(p.map((i) => i.id), [0, 2, 1]);
});
test("filters and empty text", () => {
  const items = [D, it(1, "tandai"), it(2, "none", "image")];
  assert.deepEqual(J.visibleItems(items, "ditandai").map((i) => i.id), [1]);
  assert.deepEqual(J.visibleItems(items, "gambar").map((i) => i.id), [2]);
  assert.equal(J.emptyText("dijepit"), "Belum ada yang dijepit.");
  assert.equal(J.emptyText("semua"), "Jemuran masih kosong. Salin sesuatu atau ambil screenshot.");
});
test("clock label is HH.MM in id-ID", () => assert.match(J.clockLabel(Date.UTC(2026, 0, 1, 9, 5)), /^\d{2}[.:]\d{2}$/));
