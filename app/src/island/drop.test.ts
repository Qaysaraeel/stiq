import { expect, test } from "vitest";
import { pickDrop } from "./drop";

const file = (type: string) => new File(["x"], "f", { type });

test("image file wins over text", () => {
  expect(pickDrop([file("text/plain"), file("image/png")], "halo")?.kind).toBe("image");
});
test("text when no image file", () => {
  expect(pickDrop([file("application/pdf")], "  #FF6A2B ")).toEqual({ kind: "text", text: "  #FF6A2B " });
});
test("nothing usable", () => {
  expect(pickDrop([file("application/pdf")], "   ")).toBeNull();
});
