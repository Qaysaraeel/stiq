//! SQLite storage for items and settings (`stiq.db` in the app data folder).

use crate::slots::{Item, Kind, Mark};
use rusqlite::{params, Connection, ErrorCode, OptionalExtension};
use std::path::{Path, PathBuf};

// Ids and millisecond timestamps fit in i64 (SQLite INTEGER) for ~292 million years.
const SCHEMA: &str = "
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS items (
        id INTEGER PRIMARY KEY,
        kind TEXT NOT NULL,
        path TEXT,
        thumb TEXT,
        text TEXT,
        hash TEXT NOT NULL,
        created_ms INTEGER NOT NULL,
        last_used_ms INTEGER NOT NULL,
        mark TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
";

/// How the database file was opened.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Health {
    Ok,
    /// The file was damaged, kept aside as `.rusak-<ms>`, and a new one started.
    Recovered,
    /// The file could not be used (locked, permissions): it is untouched and this run keeps items in memory.
    Unavailable,
}

fn is_corrupt(e: &rusqlite::Error) -> bool {
    matches!(e.sqlite_error_code(), Some(ErrorCode::NotADatabase | ErrorCode::DatabaseCorrupt))
}

pub struct Db {
    conn: Connection,
}

/// Enum to and from the same lowercase text serde uses ("image", "jepit", ...).
fn to_text<T: serde::Serialize>(v: T) -> String {
    serde_json::to_value(v).ok().and_then(|j| j.as_str().map(str::to_owned)).unwrap_or_default()
}
fn from_text<T: serde::de::DeserializeOwned>(s: String) -> rusqlite::Result<T> {
    serde_json::from_value(serde_json::Value::String(s)).map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))
}

impl Db {
    fn init(conn: Connection) -> rusqlite::Result<Db> {
        conn.busy_timeout(std::time::Duration::from_secs(2))?;
        conn.execute_batch(SCHEMA)?;
        if conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? == 0 {
            conn.execute_batch("PRAGMA user_version = 1;")?;
        }
        let db = Db { conn };
        // Reading every row finds damaged table pages that the header check does not.
        db.load_checked()?;
        Ok(db)
    }

    pub fn open(path: &Path) -> rusqlite::Result<Db> {
        Db::init(Connection::open(path)?)
    }

    pub fn open_in_memory() -> rusqlite::Result<Db> {
        Db::init(Connection::open_in_memory()?)
    }

    /// Opens `path`. A damaged file is kept as `stiq.db.rusak-<ms>` and a new one started; any other
    /// error leaves the file alone and runs on an in-memory database.
    pub fn open_or_recover(path: &Path) -> (Db, Health) {
        let err = match Db::open(path) {
            Ok(db) => return (db, Health::Ok),
            Err(e) => e,
        };
        let memory = || Db::open_in_memory().expect("in-memory sqlite always opens");
        if !is_corrupt(&err) {
            eprintln!("stiq: database tidak bisa dibuka ({err}); berjalan tanpa menyimpan");
            return (memory(), Health::Unavailable);
        }
        eprintln!("stiq: database rusak ({err}); file lama disimpan");
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let aside: PathBuf = path.with_file_name(format!("{name}.rusak-{}", crate::commands::now_ms()));
        let _ = std::fs::rename(path, aside);
        for ext in ["-wal", "-shm"] {
            let _ = std::fs::remove_file(path.with_file_name(format!("{name}{ext}")));
        }
        match Db::open(path) {
            Ok(db) => (db, Health::Recovered),
            Err(_) => (memory(), Health::Unavailable),
        }
    }

    #[cfg(test)]
    pub fn load(&self) -> rusqlite::Result<Vec<Item>> {
        self.load_checked().map(|(items, _)| items)
    }

    /// All items plus how many rows were skipped because they no longer parse.
    pub fn load_checked(&self) -> rusqlite::Result<(Vec<Item>, usize)> {
        let mut st = self.conn.prepare("SELECT id, kind, path, thumb, text, hash, created_ms, last_used_ms, mark FROM items")?;
        let mut rows = st.query([])?;
        let (mut items, mut skipped) = (Vec::new(), 0);
        while let Some(r) = rows.next()? {
            let item = (|| {
                Ok::<_, rusqlite::Error>(Item {
                    id: r.get::<_, i64>(0)? as u64,
                    kind: from_text::<Kind>(r.get(1)?)?,
                    path: r.get::<_, Option<String>>(2)?.map(PathBuf::from),
                    thumb: r.get::<_, Option<String>>(3)?.map(PathBuf::from),
                    text: r.get(4)?,
                    hash: r.get(5)?,
                    created_ms: r.get::<_, i64>(6)? as u64,
                    last_used_ms: r.get::<_, i64>(7)? as u64,
                    mark: from_text::<Mark>(r.get(8)?)?,
                })
            })();
            match item {
                Ok(it) => items.push(it),
                // A row that no longer parses is skipped rather than losing the whole list.
                Err(_) => skipped += 1,
            }
        }
        Ok((items, skipped))
    }

    #[cfg(test)]
    pub fn upsert_raw_for_test(&self, sql: &str) {
        self.conn.execute(sql, []).unwrap();
    }

    pub fn upsert(&self, it: &Item) -> rusqlite::Result<()> {
        let path = |p: &Option<PathBuf>| p.as_ref().map(|p| p.to_string_lossy().into_owned());
        self.conn.execute(
            "INSERT OR REPLACE INTO items (id, kind, path, thumb, text, hash, created_ms, last_used_ms, mark)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![it.id as i64, to_text(it.kind), path(&it.path), path(&it.thumb), it.text, it.hash, it.created_ms as i64, it.last_used_ms as i64, to_text(it.mark)],
        )?;
        Ok(())
    }

    pub fn delete(&self, id: u64) -> rusqlite::Result<()> {
        self.conn.execute("DELETE FROM items WHERE id = ?1", [id as i64])?;
        Ok(())
    }

    /// Deletes many rows in one transaction (one disk sync instead of one per row).
    pub fn delete_many(&self, ids: &[u64]) -> rusqlite::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        {
            let mut st = tx.prepare("DELETE FROM items WHERE id = ?1")?;
            for &id in ids {
                st.execute([id as i64])?;
            }
        }
        tx.commit()
    }

    pub fn setting(&self, key: &str) -> Option<String> {
        self.conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0)).optional().ok().flatten()
    }

    pub fn set_setting(&self, key: &str, value: &str) -> rusqlite::Result<()> {
        self.conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)", [key, value])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upsert_load_roundtrip_keeps_every_field() {
        let db = Db::open_in_memory().unwrap();
        let it = Item { id: 7, kind: Kind::Image, path: Some("/x/a.png".into()), thumb: Some("/x/a.thumb.png".into()), text: None, hash: "h".into(), created_ms: 1, last_used_ms: 2, mark: Mark::Jepit };
        db.upsert(&it).unwrap();
        let back = db.load().unwrap();
        assert_eq!(back.len(), 1);
        assert_eq!((back[0].id, back[0].mark, back[0].thumb.clone(), back[0].hash.clone()), (7, Mark::Jepit, it.thumb.clone(), "h".into()));
        assert_eq!((back[0].kind, back[0].path.clone(), back[0].created_ms, back[0].last_used_ms), (Kind::Image, it.path.clone(), 1, 2));
    }

    #[test]
    fn delete_many_removes_all_in_one_go() {
        let db = Db::open_in_memory().unwrap();
        for id in 1..=3 {
            db.upsert(&Item { id, kind: Kind::Text, path: None, thumb: None, text: Some(id.to_string()), hash: id.to_string(), created_ms: 0, last_used_ms: 0, mark: Mark::None }).unwrap();
        }
        db.delete_many(&[1, 3]).unwrap();
        assert_eq!(db.load().unwrap().iter().map(|i| i.id).collect::<Vec<_>>(), vec![2]);
    }

    #[test]
    fn delete_and_settings() {
        let db = Db::open_in_memory().unwrap();
        db.upsert(&Item { id: 1, kind: Kind::Text, path: None, thumb: None, text: Some("a".into()), hash: "a".into(), created_ms: 0, last_used_ms: 0, mark: Mark::None }).unwrap();
        db.delete(1).unwrap();
        assert!(db.load().unwrap().is_empty());
        assert_eq!(db.setting("paused"), None);
        db.set_setting("paused", "1").unwrap();
        assert_eq!(db.setting("paused").as_deref(), Some("1"));
    }

    fn tmp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("stiq-db-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn renamed(dir: &Path) -> bool {
        std::fs::read_dir(dir).unwrap().any(|e| e.unwrap().file_name().to_string_lossy().starts_with("stiq.db.rusak-"))
    }

    #[test]
    fn unparsable_rows_are_counted_as_skipped() {
        let db = Db::open_in_memory().unwrap();
        db.conn.execute("INSERT INTO items VALUES (1, 'video', NULL, NULL, NULL, 'h', 0, 0, 'none')", []).unwrap();
        let (items, skipped) = db.load_checked().unwrap();
        assert_eq!((items.len(), skipped), (0, 1));
    }

    #[test]
    fn damaged_table_pages_are_recovered_like_a_bad_header() {
        let dir = tmp_dir("pages");
        let path = dir.join("stiq.db");
        {
            let db = Db::open(&path).unwrap();
            for id in 0..200 {
                db.upsert(&Item { id, kind: Kind::Text, path: None, thumb: None, text: Some("x".repeat(200)), hash: id.to_string(), created_ms: 0, last_used_ms: 0, mark: Mark::None }).unwrap();
            }
            db.conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;").unwrap();
        }
        let mut bytes = std::fs::read(&path).unwrap();
        for b in &mut bytes[4096..] {
            *b = 0xA5;
        }
        std::fs::write(&path, bytes).unwrap();
        let (db, health) = Db::open_or_recover(&path);
        assert_eq!(health, Health::Recovered);
        assert!(db.load().unwrap().is_empty());
        assert!(renamed(&dir));
    }

    #[test]
    fn locked_database_is_not_renamed() {
        let dir = tmp_dir("locked");
        let path = dir.join("stiq.db");
        drop(Db::open(&path).unwrap());
        let holder = Connection::open(&path).unwrap();
        holder.execute_batch("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE;").unwrap();
        let (_db, health) = Db::open_or_recover(&path);
        assert_eq!(health, Health::Unavailable);
        assert!(!renamed(&dir));
        assert!(path.exists());
    }

    #[test]
    fn corrupt_file_is_kept_aside_and_a_fresh_db_opens() {
        let dir = std::env::temp_dir().join(format!("stiq-db-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("stiq.db");
        std::fs::write(&path, "ini bukan sqlite sama sekali, cukup panjang untuk header").unwrap();
        let (db, health) = Db::open_or_recover(&path);
        assert_eq!(health, Health::Recovered);
        assert!(db.load().unwrap().is_empty());
        assert!(renamed(&dir));
    }
}
