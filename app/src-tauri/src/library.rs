//! The slot store backed by SQLite: every change is written through to disk.

use crate::db::Db;
use crate::slots::{Added, CycleResult, Filter, Item, NewItem, Store};
use std::collections::HashSet;
use std::path::PathBuf;

pub struct Library {
    store: Store,
    db: Db,
    /// False when the stored list was not read in full; deleting "orphan" files would then lose images.
    complete: bool,
}

/// A failed write is logged; the in-memory line keeps working.
fn log<T>(r: rusqlite::Result<T>) {
    if let Err(e) = r {
        eprintln!("stiq: gagal menulis database: {e}");
    }
}

impl Library {
    pub fn open(db: Db) -> Library {
        let (items, complete) = match db.load_checked() {
            Ok((items, skipped)) => (items, skipped == 0),
            Err(e) => {
                eprintln!("stiq: gagal memuat item: {e}");
                (Vec::new(), false)
            }
        };
        Library { store: Store::from_items(items), db, complete }
    }

    pub fn add(&mut self, new: NewItem, now_ms: u64) -> Added {
        let added = self.store.add(new, now_ms);
        self.write(&added);
        added
    }

    fn write(&self, added: &Added) {
        log(self.db.upsert(&added.item));
        if let Some(e) = &added.evicted {
            log(self.db.delete(e.id));
        }
    }

    fn save(&self, id: u64) {
        if let Some(it) = self.store.get(id) {
            log(self.db.upsert(it));
        }
    }

    pub fn cycle_mark(&mut self, id: u64) -> Option<CycleResult> {
        let r = self.store.cycle_mark(id);
        self.save(id);
        r
    }

    pub fn touch(&mut self, id: u64, now_ms: u64) -> bool {
        let r = self.store.touch(id, now_ms);
        self.save(id);
        r
    }

    /// The row goes at once: an app quit inside the undo window keeps the delete.
    pub fn remove(&mut self, id: u64, now_ms: u64) -> Option<Item> {
        let r = self.store.remove(id, now_ms);
        if r.is_some() {
            log(self.db.delete(id));
        }
        r
    }

    pub fn undo_remove(&mut self, ids: &[u64]) -> Vec<Added> {
        let out = self.store.undo_remove(ids);
        out.iter().for_each(|a| self.write(a));
        out
    }

    pub fn clear_temporary(&mut self, now_ms: u64) -> Vec<u64> {
        let ids = self.store.clear_temporary(now_ms);
        log(self.db.delete_many(&ids));
        ids
    }

    pub fn purge_expired(&mut self, now_ms: u64) -> Vec<Item> {
        self.store.purge_expired(now_ms)
    }

    pub fn ordered(&self, filter: Filter) -> Vec<Item> {
        self.store.ordered(filter)
    }

    pub fn get(&self, id: u64) -> Option<&Item> {
        self.store.get(id)
    }

    /// Every image and thumbnail still referenced, including items in the undo window.
    pub fn files(&self) -> HashSet<PathBuf> {
        self.store
            .items()
            .iter()
            .chain(self.store.trashed())
            .flat_map(|i| [i.path.clone(), i.thumb.clone()])
            .flatten()
            .collect()
    }

    /// True when every stored item was read, so files outside `files()` are truly unused.
    pub fn sweep_safe(&self) -> bool {
        self.complete
    }

    /// A stored on/off setting; a key never written reads as off.
    pub fn flag(&self, key: &str) -> bool {
        self.db.setting(key).as_deref() == Some("1")
    }

    pub fn set_flag(&self, key: &str, on: bool) {
        log(self.db.set_setting(key, if on { "1" } else { "0" }));
    }

    pub fn number(&self, key: &str) -> Option<u64> {
        self.db.setting(key)?.parse().ok()
    }

    pub fn set_number(&self, key: &str, value: u64) {
        log(self.db.set_setting(key, &value.to_string()));
    }

    pub fn paused(&self) -> bool {
        self.flag("paused")
    }

    pub fn set_paused(&self, on: bool) {
        self.set_flag("paused", on)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slots::{Kind, Mark, TEMP_LIMIT};

    fn tmp_db(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("stiq-lib-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d.join("stiq.db")
    }

    fn new_text(t: &str) -> NewItem {
        NewItem { kind: Kind::Text, path: None, thumb: None, text: Some(t.into()), hash: t.into() }
    }

    #[test]
    fn items_and_marks_survive_reopen() {
        let path = tmp_db("reopen");
        let mut lib = Library::open(Db::open(&path).unwrap());
        let a = lib.add(new_text("a"), 1).item.id;
        lib.add(new_text("b"), 2);
        lib.cycle_mark(a);
        lib.cycle_mark(a);
        drop(lib);
        let lib = Library::open(Db::open(&path).unwrap());
        let all = lib.ordered(Filter::Semua);
        assert_eq!(all.len(), 2);
        assert_eq!((all[0].id, all[0].mark), (a, Mark::Jepit));
    }

    #[test]
    fn removed_item_is_gone_after_restart_even_inside_undo_window() {
        let path = tmp_db("undo-window");
        let mut lib = Library::open(Db::open(&path).unwrap());
        let a = lib.add(new_text("a"), 1).item.id;
        lib.remove(a, 2);
        drop(lib);
        assert!(Library::open(Db::open(&path).unwrap()).get(a).is_none());
    }

    #[test]
    fn undo_and_eviction_are_written_through() {
        let path = tmp_db("evict");
        let mut lib = Library::open(Db::open(&path).unwrap());
        let ids: Vec<u64> = (0..TEMP_LIMIT as u64).map(|n| lib.add(new_text(&n.to_string()), n).item.id).collect();
        let extra = lib.add(new_text("baru"), 100);
        assert_eq!(extra.evicted.as_ref().map(|e| e.id), Some(ids[0]));
        lib.remove(ids[1], 101);
        lib.undo_remove(&[ids[1]]);
        drop(lib);
        let lib = Library::open(Db::open(&path).unwrap());
        assert!(lib.get(ids[0]).is_none() && lib.get(ids[1]).is_some());
        assert_eq!(lib.ordered(Filter::Semua).len(), TEMP_LIMIT);
    }

    #[test]
    fn sweep_is_unsafe_when_rows_were_skipped() {
        let db = Db::open_in_memory().unwrap();
        db.upsert_raw_for_test("INSERT INTO items VALUES (1, 'video', '/a.png', NULL, NULL, 'h', 0, 0, 'none')");
        assert!(!Library::open(db).sweep_safe());
        assert!(Library::open(Db::open_in_memory().unwrap()).sweep_safe());
    }

    #[test]
    fn flags_default_off_and_persist() {
        let path = tmp_db("flags");
        let lib = Library::open(Db::open(&path).unwrap());
        assert!(!lib.flag("capture_shots"));
        lib.set_flag("capture_shots", true);
        drop(lib);
        assert!(Library::open(Db::open(&path).unwrap()).flag("capture_shots"));
    }

    #[test]
    fn paused_setting_persists() {
        let path = tmp_db("paused");
        Library::open(Db::open(&path).unwrap()).set_paused(true);
        assert!(Library::open(Db::open(&path).unwrap()).paused());
    }

    #[test]
    fn files_cover_items_and_trash() {
        let mut lib = Library::open(Db::open_in_memory().unwrap());
        let img = |p: &str| NewItem { kind: Kind::Image, path: Some(p.into()), thumb: Some(format!("{p}.t").into()), text: None, hash: p.into() };
        lib.add(img("/a.png"), 1);
        let b = lib.add(img("/b.png"), 2).item.id;
        lib.remove(b, 3);
        let f = lib.files();
        assert_eq!(f.len(), 4);
        assert!(f.contains(&PathBuf::from("/b.png.t")));
    }
}
