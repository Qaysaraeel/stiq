import { expect, test } from "vitest";
import { emptyMessage, CARD_W, LEFT_MARGIN, ROPE_TOP, SAG, STEP, cardX, edgeFade, maxOffset, ropePath, ropeY, visibleRange } from "./layout";

test("rope ends sit at ROPE_TOP and middle sags by SAG", () => {
  expect(ropeY(0, 1440)).toBe(ROPE_TOP);
  expect(ropeY(1440, 1440)).toBe(ROPE_TOP);
  expect(ropeY(720, 1440)).toBe(ROPE_TOP + SAG);
  expect(ropePath(1440)).toBe(`M 0 ${ROPE_TOP} Q 720 ${ROPE_TOP + 2 * SAG} 1440 ${ROPE_TOP}`);
});

test("few cards are centered on the rope", () => {
  const xs = [0, 1, 2].map((i) => cardX(i, 3, 1440, 0));
  expect(xs[1]).toBe(720);
  expect(xs[1] - xs[0]).toBe(STEP);
  expect(maxOffset(3, 1440)).toBe(0);
});

test("many cards start after the filter peg and scroll by offset", () => {
  expect(cardX(0, 50, 1440, 0)).toBe(LEFT_MARGIN + CARD_W / 2);
  expect(cardX(5, 50, 1440, 300)).toBe(LEFT_MARGIN + CARD_W / 2 + 5 * STEP - 300);
  const last = cardX(49, 50, 1440, maxOffset(50, 1440));
  expect(last + CARD_W / 2).toBeCloseTo(1440 - LEFT_MARGIN, 5);
});

test("cards fade out past the rope ends", () => {
  expect(edgeFade(720, 1440)).toBe(1);
  expect(edgeFade(LEFT_MARGIN + CARD_W / 2, 1440)).toBe(1);
  expect(edgeFade(LEFT_MARGIN - CARD_W, 1440)).toBe(0);
  expect(edgeFade(1440 - LEFT_MARGIN + CARD_W, 1440)).toBe(0);
});

test("visibleRange covers on-screen cards plus one each side", () => {
  expect(visibleRange(0, 1440, 0)).toEqual({ from: 0, to: 0 });
  const r = visibleRange(50, 1440, 3 * STEP);
  expect(r.from).toBe(2);
  expect(r.to).toBeGreaterThan(r.from + 6);
  expect(r.to).toBeLessThanOrEqual(50);
});

test("empty clothesline explains why", () => {
  expect(emptyMessage({ shots: "denied", clip: "on" }, "semua")).toEqual({ text: "Stiq tidak bisa membaca folder screenshot.", settings: true });
  expect(emptyMessage({ shots: "off", clip: "off" }, "semua")).toEqual({ text: "Capture mati. Nyalakan dari menu Stiq.", settings: false });
  expect(emptyMessage({ shots: "on", clip: "on" }, "semua")).toEqual({ text: "Jemuran masih kosong. Salin sesuatu atau ambil screenshot.", settings: false });
  expect(emptyMessage({ shots: "on", clip: "on" }, "dijepit").text).toBe("Belum ada yang dijepit.");
  expect(emptyMessage({ shots: "on", clip: "on" }, "ditandai").text).toBe("Belum ada yang ditandai.");
});
