use crate::access::{self, AccessState};
use crate::panel::HitRect;
use crate::library::Library;
use crate::slots::{CycleResult, Filter, Item, Kind};
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::atomic::Ordering;
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

/// Pasteboard type Stiq adds to its own writes so capture skips them (anti-loop).
pub const OWN_TYPE: &str = "dev.stiq.app.own";

pub struct AppState {
    pub store: Mutex<Library>,
    pub items_dir: PathBuf,
    pub paused: Arc<AtomicBool>,
    pub hit: Arc<Mutex<Vec<HitRect>>>,
    pub shots_on: AtomicBool,
    pub clip_on: AtomicBool,
    pub access: Mutex<AccessState>,
    /// Wakes the permission monitor at once instead of after its 5 s wait.
    pub poke: Mutex<Sender<()>>,
    pub update: Mutex<crate::updates::UpdateState>,
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64
}

/// Tells the island to reload the list.
pub fn emit_changed(app: &AppHandle) {
    let _ = app.emit("items-changed", ());
}

#[tauri::command]
pub fn list_items(filter: Filter, state: State<AppState>) -> Vec<Item> {
    state.store.lock().unwrap().ordered(filter).iter().map(Item::preview).collect()
}

#[tauri::command]
pub fn cycle_mark(id: u64, app: AppHandle, state: State<AppState>) -> Option<CycleResult> {
    let r = state.store.lock().unwrap().cycle_mark(id);
    emit_changed(&app);
    r
}

/// Copies an item to the clipboard without changing its position.
#[tauri::command]
pub fn copy_item(id: u64, state: State<AppState>) -> Result<(), String> {
    use clipboard_rs::{common::RustImage, Clipboard, ClipboardContent, ClipboardContext, RustImageData};
    let item = state.store.lock().unwrap().get(id).cloned().ok_or("item tidak ditemukan")?;
    let main = match (item.kind, &item.path, &item.text) {
        (Kind::Image, Some(p), _) => {
            ClipboardContent::Image(RustImageData::from_path(&p.to_string_lossy()).map_err(|e| e.to_string())?)
        }
        (Kind::Text, _, Some(t)) => ClipboardContent::Text(t.clone()),
        _ => return Err("item kosong".into()),
    };
    let ctx = ClipboardContext::new().map_err(|e| e.to_string())?;
    ctx.set(vec![main, ClipboardContent::Other(OWN_TYPE.into(), vec![1])]).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn touch_item(id: u64, app: AppHandle, state: State<AppState>) {
    state.store.lock().unwrap().touch(id, now_ms());
    emit_changed(&app);
}

#[tauri::command]
pub fn remove_item(id: u64, app: AppHandle, state: State<AppState>) {
    state.store.lock().unwrap().remove(id, now_ms());
    emit_changed(&app);
}

#[tauri::command]
pub fn undo_remove(ids: Vec<u64>, app: AppHandle, state: State<AppState>) {
    let added = state.store.lock().unwrap().undo_remove(&ids);
    added.iter().filter_map(|a| a.evicted.as_ref()).for_each(delete_file);
    emit_changed(&app);
}

/// Text dragged onto the clothesline.
#[tauri::command]
pub fn add_dropped_text(text: String, app: AppHandle) {
    if !crate::capture::should_skip(&[], Some(&text)) {
        crate::capture::add(&app, crate::capture::text_item(text));
    }
}

/// Image bytes dragged onto the clothesline (raw invoke body). Saved as PNG; off the main thread.
#[tauri::command]
pub async fn add_dropped_image(request: tauri::ipc::Request<'_>, app: AppHandle) -> Result<(), String> {
    use crate::capture::{add, new_file, prepare_dropped_image, MAX_IMAGE_BYTES};
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("Bukan gambar".into()) };
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err("Gambar lebih dari 50 MB".into());
    }
    let (bytes, path) = (bytes.clone(), new_file(&app));
    // Decoding, encoding and hashing a large image would block an async worker.
    let new = tauri::async_runtime::spawn_blocking(move || prepare_dropped_image(&bytes, &path)).await.map_err(|e| e.to_string())??;
    add(&app, new);
    Ok(())
}

#[tauri::command]
pub fn set_hit_regions(regions: Vec<HitRect>, state: State<AppState>) {
    *state.hit.lock().unwrap() = regions;
}

/// Deletes an item's image and thumbnail.
pub fn delete_file(item: &Item) {
    for p in [&item.path, &item.thumb].into_iter().flatten() {
        let _ = std::fs::remove_file(p);
    }
}

/// Deletes files of removed items once their undo window has passed.
pub fn start_purge(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(1));
        let gone = app.state::<AppState>().store.lock().unwrap().purge_expired(now_ms());
        gone.iter().for_each(delete_file);
    });
}

#[tauri::command]
pub fn get_access(state: State<AppState>) -> AccessState {
    *state.access.lock().unwrap()
}

/// Turns a capture source ("shots" or "clip") on or off and returns the new state at once.
/// Turning screenshots on reads the folder, which is what shows macOS's permission prompt.
/// Blocks while that prompt is open: never call on the main thread.
pub(crate) fn apply_capture(app: &AppHandle, source: &str, on: bool) -> AccessState {
    let st = app.state::<AppState>();
    let (key, flag) = match source {
        "shots" => ("capture_shots", &st.shots_on),
        _ => ("capture_clip", &st.clip_on),
    };
    flag.store(on, Ordering::Relaxed);
    st.store.lock().unwrap().set_flag(key, on);
    let (s, _) = access::compute(app);
    access::publish(app, s);
    let _ = st.poke.lock().unwrap().send(());
    s
}

#[tauri::command]
pub async fn set_capture(source: String, on: bool, app: AppHandle) -> Result<AccessState, String> {
    tauri::async_runtime::spawn_blocking(move || apply_capture(&app, &source, on)).await.map_err(|e| e.to_string())
}

/// Opens System Settings at Privacy & Security: Files and Folders for screenshots, the pane itself otherwise.
#[tauri::command]
pub fn open_privacy_settings(source: Option<String>) {
    let anchor = if source.as_deref() == Some("clip") { "Privacy" } else { "Privacy_FilesAndFolders" };
    let url = format!("x-apple.systempreferences:com.apple.preference.security?{anchor}");
    let _ = std::process::Command::new("open").arg(url).spawn();
}

/// What to do with the login item at start: `Some(true)` register (again), `Some(false)` remove.
/// Registering again while on keeps the login item pointing at the app if it was moved.
pub fn autostart_sync(want: bool, enabled_now: bool) -> Option<bool> {
    match (want, enabled_now) {
        (true, _) => Some(true),
        (false, true) => Some(false),
        (false, false) => None,
    }
}

/// Applies the result of `autostart_sync` to the login item.
pub(crate) fn apply_autostart(app: &AppHandle, want: bool) {
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    let r = match autostart_sync(want, launcher.is_enabled().unwrap_or(false)) {
        // A login item pointing into the DMG or a translocated copy disappears after a restart.
        Some(true) if !std::env::current_exe().is_ok_and(|p| crate::updates::install_location_ok(&p)) => Ok(()),
        Some(true) => launcher.enable(),
        Some(false) => launcher.disable(),
        None => Ok(()),
    };
    if let Err(e) = r {
        eprintln!("stiq: gagal mengatur jalan saat login: {e}");
    }
}

/// Stores the "Jalankan Stiq saat login" choice and applies it.
pub(crate) fn set_autostart(app: &AppHandle, on: bool) {
    app.state::<AppState>().store.lock().unwrap().set_flag("autostart", on);
    apply_autostart(app, on);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn autostart_sync_reregisters_to_follow_a_moved_app() {
        assert_eq!(autostart_sync(true, true), Some(true)); // path bisa berubah: selalu daftar ulang
        assert_eq!(autostart_sync(true, false), Some(true));
        assert_eq!(autostart_sync(false, true), Some(false));
        assert_eq!(autostart_sync(false, false), None);
    }
}
