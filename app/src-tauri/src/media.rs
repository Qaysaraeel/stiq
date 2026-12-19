//! Content hashing, card thumbnails and file housekeeping for captured images.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Thumbnail size: twice the 132x100 card, cropped to fill like the card does.
pub const THUMB_W: u32 = 264;
pub const THUMB_H: u32 = 200;

fn hash(prefix: &str, bytes: &[u8]) -> String {
    let mut h = blake3::Hasher::new();
    h.update(prefix.as_bytes());
    h.update(bytes);
    h.finalize().to_hex().to_string()
}

pub fn hash_text(text: &str) -> String {
    hash("text:", text.as_bytes())
}

pub fn hash_file(path: &Path) -> std::io::Result<String> {
    Ok(hash("image:", &std::fs::read(path)?))
}

pub fn thumb_path(image: &Path) -> PathBuf {
    let stem = image.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    image.with_file_name(format!("{stem}.thumb.png"))
}

pub fn make_thumb(src: &Path) -> image::ImageResult<PathBuf> {
    let dst = thumb_path(src);
    image::open(src)?.resize_to_fill(THUMB_W, THUMB_H, image::imageops::FilterType::Triangle).save(&dst)?;
    Ok(dst)
}

/// True once the file is non-empty and its size holds across two reads 150 ms apart.
pub fn wait_stable(path: &Path, timeout: Duration) -> bool {
    let size = || std::fs::metadata(path).map(|m| m.len()).ok();
    let start = std::time::Instant::now();
    let mut last = size();
    while start.elapsed() < timeout {
        std::thread::sleep(Duration::from_millis(150));
        let now = size();
        if now.is_some_and(|n| n > 0) && now == last {
            return true;
        }
        last = now;
    }
    false
}

/// Deletes files in `dir` that no item refers to; returns how many.
pub fn remove_orphans(dir: &Path, keep: &HashSet<PathBuf>) -> usize {
    let Ok(entries) = std::fs::read_dir(dir) else { return 0 };
    entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && !keep.contains(p))
        .filter(|p| std::fs::remove_file(p).is_ok())
        .count()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("stiq-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn hash_differs_by_kind_and_is_stable() {
        assert_eq!(hash_text("abc"), hash_text("abc"));
        assert_ne!(hash_text("abc"), hash_text("abd"));
        let d = tmp("hash");
        let f = d.join("a.bin");
        std::fs::write(&f, "abc").unwrap();
        assert_ne!(hash_file(&f).unwrap(), hash_text("abc"));
    }

    #[test]
    fn thumb_fills_card_size() {
        let d = tmp("thumb");
        let src = d.join("big.png");
        image::RgbaImage::new(1000, 300).save(&src).unwrap();
        let t = make_thumb(&src).unwrap();
        assert_eq!(t, d.join("big.thumb.png"));
        assert_eq!(image::image_dimensions(&t).unwrap(), (THUMB_W, THUMB_H));
    }

    #[test]
    fn remove_orphans_keeps_listed_files() {
        let d = tmp("orphans");
        for n in ["a.png", "a.thumb.png", "b.png"] {
            std::fs::write(d.join(n), "x").unwrap();
        }
        let keep = HashSet::from([d.join("a.png"), d.join("a.thumb.png")]);
        assert_eq!(remove_orphans(&d, &keep), 1);
        assert!(d.join("a.png").exists() && !d.join("b.png").exists());
    }

    #[test]
    fn wait_stable_is_false_for_missing_file() {
        assert!(!wait_stable(Path::new("/tidak/ada.png"), Duration::from_millis(400)));
    }
}
