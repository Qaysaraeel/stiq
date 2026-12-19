import { expect, test } from "vitest";
import { tryStatus } from "./status";

test("berhasil as soon as anything was captured", () => {
  expect(tryStatus({ shots: "denied", clip: "on" }, true)).toBe("berhasil");
});
test("mati when both sources are off", () => {
  expect(tryStatus({ shots: "off", clip: "off" }, false)).toBe("mati");
});
test("ditolak when the only enabled source is denied", () => {
  expect(tryStatus({ shots: "denied", clip: "off" }, false)).toBe("ditolak");
});
test("menunggu while a source is on", () => {
  expect(tryStatus({ shots: "on", clip: "off" }, false)).toBe("menunggu");
});
