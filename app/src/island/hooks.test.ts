import { expect, test, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

import { invoke } from "@tauri-apps/api/core";
import { keepOrder, loadItems } from "./hooks";
import type { Item } from "./types";

const it = (id: number): Item => ({ id, kind: "text", path: null, thumb: null, text: String(id), created_ms: 0, last_used_ms: 0, mark: "none" });

test("keepOrder keeps previous positions and puts new ids first", () => {
  const prev = [it(1), it(2), it(3)];
  const fresh = [it(3), it(4), it(1)]; // 2 removed, 4 added, 3 moved to front
  expect(keepOrder(fresh, prev).map((i) => i.id)).toEqual([4, 1, 3]);
});

test("keepOrder puts new ids after the Jepit cards", () => {
  const pin = { ...it(1), mark: "jepit" as const };
  const prev = [pin, it(2)];
  const fresh = [pin, it(9), it(2)];
  expect(keepOrder(fresh, prev).map((i) => i.id)).toEqual([1, 9, 2]);
});

test("loadItems drops a reply that arrives after the filter changed", async () => {
  vi.mocked(invoke).mockResolvedValueOnce([it(1)]);
  const set = vi.fn();
  let current = true;
  const p = loadItems("semua", () => current, set);
  current = false;
  await p;
  expect(set).not.toHaveBeenCalled();
});

test("loadItems sets the reply while the filter is current", async () => {
  vi.mocked(invoke).mockResolvedValueOnce([it(1)]);
  const set = vi.fn();
  await loadItems("semua", () => true, set);
  expect(set).toHaveBeenCalledWith([it(1)]);
});
