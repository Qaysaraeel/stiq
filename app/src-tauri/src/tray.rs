use crate::access::{Access, AccessState};
use crate::commands::{apply_capture, emit_changed, now_ms, open_privacy_settings, set_autostart, AppState};
use std::sync::atomic::Ordering;
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

/// Template icon: a clothesline with two cards, 36 px drawn for 18 pt @2x (source: app/icon-src/make.py).
fn icon() -> tauri::image::Image<'static> {
    let png = image::load_from_memory(include_bytes!("../icons/tray@2x.png"))
        .expect("bundled tray icon is a valid PNG")
        .to_rgba8();
    let (w, h) = png.dimensions();
    tauri::image::Image::new_owned(png.into_raw(), w, h)
}

/// Warning line shown while a switched-on source is blocked by macOS.
fn warning(s: AccessState) -> Option<(&'static str, &'static str)> {
    match (s.shots, s.clip) {
        (Access::Denied, _) => Some(("⚠ Akses folder screenshot ditolak", "shots")),
        (_, Access::Denied) => Some(("⚠ Akses clipboard ditolak", "clip")),
        _ => None,
    }
}

/// The whole menu for the current state; rebuilt whenever that state changes.
fn build(app: &AppHandle, s: AccessState) -> tauri::Result<Menu<Wry>> {
    let paused = app.state::<AppState>().paused.load(Ordering::Relaxed);
    let mut items: Vec<Box<dyn IsMenuItem<Wry>>> = Vec::new();
    if let Some((text, source)) = warning(s) {
        items.push(Box::new(MenuItem::with_id(app, format!("settings-{source}"), text, true, None::<&str>)?));
    }
    items.push(Box::new(CheckMenuItem::with_id(app, "shots", "Tangkap screenshot", true, s.shots != Access::Off, None::<&str>)?));
    items.push(Box::new(CheckMenuItem::with_id(app, "clip", "Tangkap teks dan gambar yang disalin", true, s.clip != Access::Off, None::<&str>)?));
    let pause = if paused { "Lanjutkan capture" } else { "Jeda capture" };
    items.push(Box::new(MenuItem::with_id(app, "pause", pause, true, None::<&str>)?));
    items.push(Box::new(MenuItem::with_id(app, "clear", "Bersihkan item sementara", true, None::<&str>)?));
    let autostart = app.state::<AppState>().store.lock().unwrap().flag("autostart");
    items.push(Box::new(CheckMenuItem::with_id(app, "autostart", "Jalankan saat login", true, autostart, None::<&str>)?));
    let update = crate::updates::current(app);
    let label = crate::updates::update_menu_label(&update);
    items.push(Box::new(MenuItem::with_id(app, "update", label, crate::updates::menu_enabled(&update), None::<&str>)?));
    items.push(Box::new(MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?));
    let refs: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|i| i.as_ref()).collect();
    Menu::with_items(app, &refs)
}

/// Rebuilds the tray menu for a new permission state.
pub fn show_access(app: &AppHandle, s: AccessState) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("stiq"), build(app, s)) {
        let _ = tray.set_menu(Some(menu));
    }
}

/// Rebuilds the tray menu with the current permission and update state.
pub fn refresh(app: &AppHandle) {
    show_access(app, current(app));
}

fn current(app: &AppHandle) -> AccessState {
    *app.state::<AppState>().access.lock().unwrap()
}

/// Left click emits "toggle-jemuran"; the menu switches capture sources, pauses, clears or quits.
pub fn init(app: &AppHandle) -> tauri::Result<()> {
    TrayIconBuilder::with_id("stiq")
        .icon_templated(icon())
        .tooltip("Stiq")
        .menu(&build(app, current(app))?)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, e| match e.id().as_ref() {
            id @ ("shots" | "clip") => {
                let on = match id {
                    "shots" => current(app).shots == Access::Off,
                    _ => current(app).clip == Access::Off,
                };
                let (app, id) = (app.clone(), id.to_owned());
                // Turning screenshots on may block on macOS's permission prompt: keep it off the main thread.
                std::thread::spawn(move || {
                    let s = apply_capture(&app, &id, on);
                    show_access(&app, s);
                });
            }
            "settings-shots" => open_privacy_settings(Some("shots".into())),
            "settings-clip" => open_privacy_settings(Some("clip".into())),
            "pause" => {
                let st = app.state::<AppState>();
                let now = !st.paused.load(Ordering::Relaxed);
                st.paused.store(now, Ordering::Relaxed);
                st.store.lock().unwrap().set_paused(now);
                show_access(app, current(app));
                let _ = app.emit("pause-changed", now);
            }
            // No confirmation: the island shows a 5 s undo for the whole batch; Jepit stays.
            "clear" => {
                let ids = app.state::<AppState>().store.lock().unwrap().clear_temporary(now_ms());
                let _ = app.emit("cleared", ids);
                emit_changed(app);
            }
            "autostart" => {
                let on = !app.state::<AppState>().store.lock().unwrap().flag("autostart");
                set_autostart(app, on);
                show_access(app, current(app));
            }
            "update" => match crate::updates::current(app) {
                crate::updates::UpdateState::Available(_) => crate::updates::install(app.clone()),
                _ => crate::updates::check(app.clone(), true),
            },
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                let _ = tray.app_handle().emit("toggle-jemuran", ());
            }
        })
        .build(app)?;
    Ok(())
}
