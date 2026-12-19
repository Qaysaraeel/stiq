use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::ShortcutState;

mod access;
mod capture;
mod commands;
mod db;
mod library;
mod media;
mod onboarding;
mod panel;
mod slots;
mod tray;
mod updates;

use commands::AppState;

/// Where Stiq keeps its data. `STIQ_PROFILE=<name>` (letters, digits, dashes) uses a separate
/// folder inside the app data folder, so tests such as `scripts/soak.sh` never touch real items.
fn data_dir(base: &std::path::Path, profile: Option<&str>) -> std::path::PathBuf {
    match profile {
        Some(p) if !p.is_empty() && p.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') => {
            base.join("profiles").join(p)
        }
        _ => base.to_path_buf(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // First, so a second launch exits before it opens anything; the running Stiq opens its clothesline.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if app.state::<AppState>().store.lock().unwrap().flag("onboarded") {
                let _ = app.emit("toggle-jemuran", ());
            } else {
                let _ = onboarding::show(app);
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_nspanel::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_shortcuts(["alt+space"])
                .expect("valid shortcut")
                .with_handler(|app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        let _ = app.emit("toggle-jemuran", ());
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            commands::list_items,
            commands::cycle_mark,
            commands::copy_item,
            commands::touch_item,
            commands::remove_item,
            commands::undo_remove,
            commands::set_hit_regions,
            commands::add_dropped_text,
            commands::add_dropped_image,
            commands::get_access,
            commands::set_capture,
            commands::open_privacy_settings,
            onboarding::finish_onboarding,
            panel::follow_cursor,
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let data_dir = data_dir(&app.path().app_data_dir()?, std::env::var("STIQ_PROFILE").ok().as_deref());
            let items_dir = data_dir.join("items");
            std::fs::create_dir_all(&items_dir)?;
            let (db, health) = db::Db::open_or_recover(&data_dir.join("stiq.db"));
            let library = library::Library::open(db);
            // Files of items deleted before the last quit are dropped, but only when the stored
            // list is whole: after a damaged or unreadable database every image is kept.
            if health == db::Health::Ok && library.sweep_safe() {
                media::remove_orphans(&items_dir, &library.files());
            }
            let paused = Arc::new(AtomicBool::new(library.paused()));
            let hit = Arc::new(Mutex::new(Vec::new()));
            let (onboarded, autostart) = (library.flag("onboarded"), library.flag("autostart"));
            let shots_on = AtomicBool::new(library.flag("capture_shots"));
            let clip_on = AtomicBool::new(library.flag("capture_clip"));
            let (poke, poked) = std::sync::mpsc::channel();
            let access = Mutex::new(access::AccessState { shots: access::Access::Off, clip: access::Access::Off });
            app.manage(AppState { store: Mutex::new(library), items_dir, paused: paused.clone(), hit: hit.clone(), shots_on, clip_on, access, poke: Mutex::new(poke), update: Mutex::default() });
            // A test profile never touches the real login item.
            let profile = std::env::var_os("STIQ_PROFILE").is_some();
            if onboarded && !profile {
                commands::apply_autostart(app.handle(), autostart);
            } else if !onboarded {
                onboarding::show(app.handle())?;
            }
            tray::init(app.handle())?;
            updates::start(app.handle().clone());
            panel::create(app.handle())?;
            panel::start_click_through(app.handle().clone(), hit);
            commands::start_purge(app.handle().clone());
            let shots = capture::start(app.handle().clone());
            access::start_monitor(app.handle().clone(), poked, shots);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn profile_dir_stays_inside_app_data() {
        let base = Path::new("/a/dev.stiq.app");
        assert_eq!(data_dir(base, None), base);
        assert_eq!(data_dir(base, Some("soak")), base.join("profiles/soak"));
        assert_eq!(data_dir(base, Some("../x")), base); // nama tidak sah diabaikan
    }
}
