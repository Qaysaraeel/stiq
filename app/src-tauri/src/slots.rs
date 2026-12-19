//! Item store: 50 rotating temporary slots, max 3 Jepit, Tandai as a visual mark.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

pub const TEMP_LIMIT: usize = 50;
pub const PIN_LIMIT: usize = 3;
/// How long a removed item stays undoable before its file may be deleted.
pub const UNDO_MS: u64 = 5000;
/// Extra time before a trashed item is purged: the toast and the purge loop run on separate clocks.
pub const UNDO_GRACE_MS: u64 = 1500;
/// Characters of text sent to the UI; copying always uses the full text.
pub const PREVIEW_CHARS: usize = 280;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Image,
    Text,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mark {
    None,
    Tandai,
    Jepit,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Filter {
    Semua,
    Gambar,
    Teks,
    Dijepit,
    Ditandai,
}

#[derive(Clone, Debug, Serialize)]
pub struct Item {
    pub id: u64,
    pub kind: Kind,
    pub path: Option<PathBuf>,
    pub thumb: Option<PathBuf>,
    pub text: Option<String>,
    /// Content hash; equal hashes are the same capture.
    #[serde(skip)]
    pub hash: String,
    pub created_ms: u64,
    pub last_used_ms: u64,
    pub mark: Mark,
}

impl Item {
    /// Copy for the UI with text cut to PREVIEW_CHARS characters.
    pub fn preview(&self) -> Item {
        let mut p = self.clone();
        if let Some(t) = &self.text {
            if t.chars().count() > PREVIEW_CHARS {
                p.text = Some(t.chars().take(PREVIEW_CHARS).chain(std::iter::once('…')).collect());
            }
        }
        p
    }
}

/// A capture before it gets an id and timestamps.
pub struct NewItem {
    pub kind: Kind,
    pub path: Option<PathBuf>,
    pub thumb: Option<PathBuf>,
    pub text: Option<String>,
    pub hash: String,
}

#[derive(Debug)]
pub struct Added {
    pub item: Item,
    pub evicted: Option<Item>,
    /// The content was already on the line: `item` is the existing one, moved to the front.
    pub duplicate: bool,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct CycleResult {
    pub mark: Mark,
    pub pin_limit_hit: bool,
}

#[derive(Default)]
pub struct Store {
    items: Vec<Item>,
    trash: Vec<(Item, u64)>,
    next_id: u64,
}

impl Store {
    pub fn from_items(items: Vec<Item>) -> Store {
        let next_id = items.iter().map(|i| i.id).max().unwrap_or(0);
        Store { items, trash: Vec::new(), next_id }
    }

    pub fn items(&self) -> &[Item] {
        &self.items
    }

    /// Items waiting out their undo window.
    pub fn trashed(&self) -> impl Iterator<Item = &Item> {
        self.trash.iter().map(|(i, _)| i)
    }

    pub fn add(&mut self, new: NewItem, now_ms: u64) -> Added {
        if let Some(old) = self.items.iter_mut().find(|i| i.hash == new.hash) {
            old.last_used_ms = now_ms;
            return Added { item: old.clone(), evicted: None, duplicate: true };
        }
        self.next_id += 1;
        let NewItem { kind, path, thumb, text, hash } = new;
        let item = Item { id: self.next_id, kind, path, thumb, text, hash, created_ms: now_ms, last_used_ms: now_ms, mark: Mark::None };
        self.insert(item)
    }

    fn insert(&mut self, item: Item) -> Added {
        self.items.push(item.clone());
        let evicted = self.evict_if_full(item.id);
        Added { item, evicted, duplicate: false }
    }

    /// Removes the least recently used non-Jepit item (never `keep`, the one just inserted)
    /// when temporaries exceed TEMP_LIMIT.
    fn evict_if_full(&mut self, keep: u64) -> Option<Item> {
        let temps = self.items.iter().filter(|i| i.mark != Mark::Jepit).count();
        if temps <= TEMP_LIMIT {
            return None;
        }
        let idx = self
            .items
            .iter()
            .enumerate()
            .filter(|(_, i)| i.mark != Mark::Jepit && i.id != keep)
            .min_by_key(|(_, i)| (i.last_used_ms, i.id))
            .map(|(n, _)| n)?;
        Some(self.items.remove(idx))
    }

    pub fn get(&self, id: u64) -> Option<&Item> {
        self.items.iter().find(|i| i.id == id)
    }

    fn get_mut(&mut self, id: u64) -> Option<&mut Item> {
        self.items.iter_mut().find(|i| i.id == id)
    }

    pub fn cycle_mark(&mut self, id: u64) -> Option<CycleResult> {
        let pins = self.items.iter().filter(|i| i.mark == Mark::Jepit).count();
        let item = self.get_mut(id)?;
        let (mark, pin_limit_hit) = match item.mark {
            Mark::None => (Mark::Tandai, false),
            Mark::Tandai if pins >= PIN_LIMIT => (Mark::None, true),
            Mark::Tandai => (Mark::Jepit, false),
            Mark::Jepit => (Mark::None, false),
        };
        item.mark = mark;
        Some(CycleResult { mark, pin_limit_hit })
    }

    pub fn touch(&mut self, id: u64, now_ms: u64) -> bool {
        self.get_mut(id).map(|i| i.last_used_ms = now_ms).is_some()
    }

    pub fn remove(&mut self, id: u64, now_ms: u64) -> Option<Item> {
        let idx = self.items.iter().position(|i| i.id == id)?;
        let item = self.items.remove(idx);
        self.trash.push((item.clone(), now_ms + UNDO_MS));
        Some(item)
    }

    /// Moves every non-Jepit item to the trash (undoable for UNDO_MS); returns their ids.
    pub fn clear_temporary(&mut self, now_ms: u64) -> Vec<u64> {
        let (temps, keep): (Vec<_>, Vec<_>) = self.items.drain(..).partition(|i| i.mark != Mark::Jepit);
        self.items = keep;
        let ids = temps.iter().map(|i| i.id).collect();
        self.trash.extend(temps.into_iter().map(|i| (i, now_ms + UNDO_MS)));
        ids
    }

    /// Restores trashed items. One whose content is back on the line already stays in the trash.
    pub fn undo_remove(&mut self, ids: &[u64]) -> Vec<Added> {
        let mut out = Vec::new();
        for &id in ids {
            let Some(idx) = self.trash.iter().position(|(i, _)| i.id == id) else { continue };
            if self.items.iter().any(|i| i.hash == self.trash[idx].0.hash) {
                continue;
            }
            let (mut item, _) = self.trash.remove(idx);
            // Pins may have been filled while the item was in the trash; never exceed PIN_LIMIT.
            if item.mark == Mark::Jepit && self.items.iter().filter(|i| i.mark == Mark::Jepit).count() >= PIN_LIMIT {
                item.mark = Mark::None;
            }
            out.push(self.insert(item));
        }
        out
    }

    pub fn purge_expired(&mut self, now_ms: u64) -> Vec<Item> {
        let (gone, keep): (Vec<_>, Vec<_>) = self.trash.drain(..).partition(|(_, d)| *d + UNDO_GRACE_MS <= now_ms);
        self.trash = keep;
        gone.into_iter().map(|(i, _)| i).collect()
    }

    pub fn ordered(&self, filter: Filter) -> Vec<Item> {
        let mut v: Vec<Item> = self
            .items
            .iter()
            .filter(|i| match filter {
                Filter::Semua => true,
                Filter::Gambar => i.kind == Kind::Image,
                Filter::Teks => i.kind == Kind::Text,
                Filter::Dijepit => i.mark == Mark::Jepit,
                Filter::Ditandai => i.mark == Mark::Tandai,
            })
            .cloned()
            .collect();
        v.sort_by_key(|i| (i.mark != Mark::Jepit, std::cmp::Reverse((i.last_used_ms, i.id))));
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn new_text(t: &str) -> NewItem {
        NewItem { kind: Kind::Text, path: None, thumb: None, text: Some(t.into()), hash: t.into() }
    }

    /// Adds a text item; the hash is the text itself, so equal texts are duplicates.
    fn text(s: &mut Store, t: &str, now: u64) -> u64 {
        s.add(new_text(t), now).item.id
    }

    fn ids(v: &[Item]) -> Vec<u64> {
        v.iter().map(|i| i.id).collect()
    }

    #[test]
    fn add_51_temporary_evicts_oldest_by_last_used() {
        let mut s = Store::default();
        for n in 0..50 {
            text(&mut s, &format!("x{n}"), n);
        }
        let added = s.add(new_text("y"), 100);
        assert_eq!(s.ordered(Filter::Semua).len(), 50);
        assert_eq!(added.evicted.map(|i| i.id), Some(1));
    }

    #[test]
    fn jepit_never_evicted() {
        let mut s = Store::default();
        let id = text(&mut s, "pin", 0);
        s.cycle_mark(id);
        s.cycle_mark(id);
        assert_eq!(s.get(id).unwrap().mark, Mark::Jepit);
        for n in 1..=60 {
            text(&mut s, &format!("x{n}"), n);
        }
        assert!(s.get(id).is_some());
        assert_eq!(s.ordered(Filter::Semua).len(), 51);
    }

    #[test]
    fn tandai_is_not_protected() {
        let mut s = Store::default();
        let id = text(&mut s, "mark", 0);
        s.cycle_mark(id);
        assert_eq!(s.get(id).unwrap().mark, Mark::Tandai);
        for n in 1..=50 {
            text(&mut s, &format!("x{n}"), n);
        }
        assert!(s.get(id).is_none());
    }

    #[test]
    fn cycle_goes_none_tandai_jepit_none() {
        let mut s = Store::default();
        let id = text(&mut s, "a", 0);
        let marks: Vec<Mark> = (0..3).map(|_| s.cycle_mark(id).unwrap().mark).collect();
        assert_eq!(marks, vec![Mark::Tandai, Mark::Jepit, Mark::None]);
    }

    #[test]
    fn cycle_skips_jepit_when_three_pinned() {
        let mut s = Store::default();
        for n in 0..3 {
            let id = text(&mut s, &format!("p{n}"), n);
            s.cycle_mark(id);
            s.cycle_mark(id);
        }
        let id = text(&mut s, "fourth", 10);
        let first = s.cycle_mark(id).unwrap();
        assert_eq!(first.mark, Mark::Tandai);
        assert!(!first.pin_limit_hit);
        let second = s.cycle_mark(id).unwrap();
        assert_eq!(second.mark, Mark::None);
        assert!(second.pin_limit_hit);
        assert_eq!(s.ordered(Filter::Dijepit).len(), 3);
    }

    #[test]
    fn ordered_puts_jepit_left_then_last_used_desc() {
        let mut s = Store::default();
        let a = text(&mut s, "a", 1);
        let b = text(&mut s, "b", 2);
        let c = text(&mut s, "c", 3);
        s.cycle_mark(a);
        s.cycle_mark(a);
        assert_eq!(ids(&s.ordered(Filter::Semua)), vec![a, c, b]);
    }

    #[test]
    fn touch_moves_item_to_front_of_non_pinned() {
        let mut s = Store::default();
        let a = text(&mut s, "a", 1);
        let b = text(&mut s, "b", 2);
        assert!(s.touch(a, 5));
        assert_eq!(ids(&s.ordered(Filter::Semua)), vec![a, b]);
    }

    #[test]
    fn filters_gambar_teks_dijepit_ditandai() {
        let mut s = Store::default();
        let img = s.add(NewItem { kind: Kind::Image, path: Some("/i.png".into()), thumb: None, text: None, hash: "img".into() }, 1).item.id;
        let t = text(&mut s, "t", 2);
        let pinned = text(&mut s, "p", 3);
        s.cycle_mark(pinned);
        s.cycle_mark(pinned);
        s.cycle_mark(t);
        assert_eq!(ids(&s.ordered(Filter::Gambar)), vec![img]);
        assert_eq!(ids(&s.ordered(Filter::Teks)), vec![pinned, t]);
        assert_eq!(ids(&s.ordered(Filter::Dijepit)), vec![pinned]);
        assert_eq!(ids(&s.ordered(Filter::Ditandai)), vec![t]);
        assert_eq!(s.ordered(Filter::Semua).len(), 3);
    }

    #[test]
    fn undo_remove_at_full_capacity_evicts_oldest_temporary_not_jepit() {
        let mut s = Store::default();
        let pinned = text(&mut s, "p", 0);
        s.cycle_mark(pinned);
        s.cycle_mark(pinned);
        let gone = text(&mut s, "gone", 1);
        s.remove(gone, 2);
        for n in 10..60 {
            text(&mut s, &format!("x{n}"), n);
        }
        let restored = s.undo_remove(&[gone]).pop().unwrap();
        assert_eq!(restored.item.id, gone);
        assert!(restored.evicted.is_some());
        assert!(s.get(pinned).is_some());
        assert!(s.get(gone).is_some());
        assert_eq!(s.ordered(Filter::Semua).len(), 51);
    }

    #[test]
    fn purge_returns_only_expired_trash() {
        let mut s = Store::default();
        let a = text(&mut s, "a", 0);
        let b = text(&mut s, "b", 0);
        s.remove(a, 1000);
        s.remove(b, 3000);
        let grace = UNDO_GRACE_MS;
        assert!(s.purge_expired(5999 + grace).is_empty());
        assert_eq!(ids(&s.purge_expired(6000 + grace)), vec![a]);
        assert!(s.undo_remove(&[a]).is_empty());
        assert_eq!(ids(&s.purge_expired(8000 + grace)), vec![b]);
    }

    #[test]
    fn undo_clicked_just_after_the_toast_window_still_works() {
        let mut s = Store::default();
        let a = text(&mut s, "a", 0);
        s.remove(a, 0);
        // The toast and the purge loop run on separate clocks; a click at the toast's end can land late.
        assert!(s.purge_expired(UNDO_MS + 1000).is_empty());
        assert_eq!(s.undo_remove(&[a]).len(), 1);
    }

    #[test]
    fn undo_of_jepit_when_three_pinned_restores_unpinned() {
        let mut s = Store::default();
        let pin = |s: &mut Store, id| {
            s.cycle_mark(id);
            s.cycle_mark(id);
        };
        let ids: Vec<u64> = (0..4).map(|n| text(&mut s, &format!("p{n}"), n)).collect();
        for &id in &ids[..3] {
            pin(&mut s, id);
        }
        s.remove(ids[2], 10);
        pin(&mut s, ids[3]);
        let back = s.undo_remove(&[ids[2]]).pop().unwrap();
        assert_eq!(back.item.mark, Mark::None);
        assert_eq!(s.get(ids[2]).unwrap().mark, Mark::None);
        assert_eq!(s.ordered(Filter::Dijepit).len(), 3);
    }

    #[test]
    fn unknown_id_returns_none_everywhere() {
        let mut s = Store::default();
        assert!(s.cycle_mark(99).is_none());
        assert!(!s.touch(99, 1));
        assert!(s.remove(99, 1).is_none());
        assert!(s.undo_remove(&[99]).is_empty());
        assert!(s.get(99).is_none());
    }

    #[test]
    fn same_hash_touches_existing_instead_of_adding() {
        let mut s = Store::default();
        let a = text(&mut s, "#FF6A2B", 1);
        text(&mut s, "lain", 2);
        let again = s.add(NewItem { kind: Kind::Text, path: None, thumb: None, text: Some("#FF6A2B".into()), hash: "#FF6A2B".into() }, 9);
        assert!(again.duplicate);
        assert_eq!(again.item.id, a);
        assert_eq!(s.items().len(), 2);
        assert_eq!(s.ordered(Filter::Semua)[0].id, a);
    }

    #[test]
    fn undo_skips_item_whose_content_came_back_meanwhile() {
        let mut s = Store::default();
        let a = text(&mut s, "x", 1);
        s.remove(a, 2);
        text(&mut s, "x", 3);
        assert!(s.undo_remove(&[a]).is_empty());
        assert_eq!(s.items().len(), 1);
    }

    #[test]
    fn clear_temporary_keeps_jepit_and_is_undoable() {
        let mut s = Store::default();
        let pin = text(&mut s, "p", 1);
        s.cycle_mark(pin);
        s.cycle_mark(pin);
        let t1 = text(&mut s, "a", 2);
        let t2 = text(&mut s, "b", 3);
        let mut gone = s.clear_temporary(4);
        gone.sort();
        assert_eq!(gone, vec![t1, t2]);
        assert_eq!(s.items().len(), 1);
        assert_eq!(s.undo_remove(&gone).len(), 2);
        assert_eq!(s.items().len(), 3);
    }

    #[test]
    fn preview_cuts_long_multibyte_text_on_char_boundary() {
        let mut s = Store::default();
        let long = "🙂é".repeat(200);
        let id = text(&mut s, &long, 1);
        let p = s.get(id).unwrap().preview();
        let t = p.text.unwrap();
        assert_eq!(t.chars().count(), PREVIEW_CHARS + 1);
        assert!(t.ends_with('…'));
        assert_eq!(s.get(id).unwrap().text.as_deref(), Some(long.as_str()));
    }

    #[test]
    fn from_items_continues_ids() {
        let mut s = Store::default();
        text(&mut s, "a", 1);
        let b = text(&mut s, "b", 2);
        let mut r = Store::from_items(s.items().to_vec());
        assert!(text(&mut r, "c", 3) > b);
    }
}
