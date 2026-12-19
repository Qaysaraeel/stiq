import { RefObject, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Filter, Item } from "./types";

/// Keeps `fresh` in the order of `prev` so cards do not move while the cursor is over them.
/// Ids missing from `prev` (new captures) go right after the Jepit cards.
export function keepOrder(fresh: Item[], prev: Item[]): Item[] {
  const at = new Map(prev.map((it, i) => [it.id, i]));
  const newRank = prev.filter((it) => it.mark === "jepit").length - 0.5;
  return [...fresh].sort((a, b) => (at.get(a.id) ?? newRank) - (at.get(b.id) ?? newRank));
}

/// Loads the list for `filter` and hands it to `set` only if `filter` is still the one shown,
/// so a slow reply for an old filter cannot overwrite the new one.
export function loadItems(filter: Filter, isCurrent: () => boolean, set: (items: Item[]) => void): Promise<void> {
  return invoke<Item[]>("list_items", { filter }).then((fresh) => {
    if (isCurrent()) set(fresh);
  });
}

/// Items from Rust for `filter`; while `frozen`, contents update but positions do not.
export function useItems(filter: Filter, frozen: boolean): Item[] {
  const [items, setItems] = useState<Item[]>([]);
  const frozenRef = useRef(frozen);
  frozenRef.current = frozen;

  useEffect(() => {
    let current = true;
    const load = () => loadItems(filter, () => current, (fresh) => setItems((prev) => (frozenRef.current ? keepOrder(fresh, prev) : fresh)));
    load();
    const un = listen("items-changed", load);
    return () => {
      current = false;
      un.then((f) => f());
    };
  }, [filter]);

  // Apply the real order as soon as the cursor leaves the cards.
  useEffect(() => {
    let current = true;
    if (!frozen) loadItems(filter, () => current, setItems);
    return () => {
      current = false;
    };
  }, [frozen, filter]);

  return items;
}

/// Reports every `[data-hit]` rect to Rust whenever the DOM under `root` changes, so only
/// those receive clicks. Covers state local to child components (filter menu, hover buttons).
export function useHitRegions(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    let settle: number | undefined;
    const send = () => {
      frame = 0;
      const rects = [...el.querySelectorAll<HTMLElement>("[data-hit]")].map((n) => {
        const r = n.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      });
      invoke("set_hit_regions", { regions: rects });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(send);
      // Motion moves elements after the last mutation; send once more when it settles.
      window.clearTimeout(settle);
      settle = window.setTimeout(send, 700);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(el, { childList: true, subtree: true, attributes: true });
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
    };
  }, [root]);
}
