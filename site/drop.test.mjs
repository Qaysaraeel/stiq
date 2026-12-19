import { test } from "node:test"; import assert from "node:assert/strict"; import { classifyDrop } from "./drop.js";
test("classify_drop", () => {
  assert.equal(classifyDrop(["Files"], [{ type: "image/png" }]), "image");
  assert.equal(classifyDrop(["Files"], [{ type: "application/pdf" }]), "reject");
  assert.equal(classifyDrop(["text/plain"], []), "text");
  assert.equal(classifyDrop([], []), "none");
});
