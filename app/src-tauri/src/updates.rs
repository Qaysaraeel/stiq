//! In-app updates from GitHub Releases (tauri-plugin-updater), shown only in the tray menu.

use crate::commands::{now_ms, AppState};
use std::path::Path;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

const DAY_MS: u64 = 86_400_000;
const CHECKED_AT: &str = "update_checked_at";

#[derive(Clone, Debug, Default, PartialEq)]
pub enum UpdateState {
    #[default]
    Idle,
    Checking,
    Available(String),
    Downloading,
    Failed,
    UpToDate,
    WrongPlace,
}

/// Automatic checks run at most once a day after a successful one; a clock that moved back never blocks them.
pub fn should_check(last_ms: Option<u64>, now_ms: u64) -> bool {
    last_ms.is_none_or(|last| now_ms < last || now_ms - last >= DAY_MS)
}

/// An app run from the DMG or from a translocated Downloads copy cannot replace itself.
pub fn install_location_ok(exe: &Path) -> bool {
    let p = exe.to_string_lossy();
    !p.contains("/AppTranslocation/") && !p.starts_with("/Volumes/")
}

pub fn update_menu_label(s: &UpdateState) -> String {
    match s {
        UpdateState::Idle => "Periksa pembaruan…".into(),
        UpdateState::Checking => "Memeriksa pembaruan…".into(),
        UpdateState::Available(v) => format!("Perbarui ke {v}…"),
        UpdateState::Downloading => "Mengunduh pembaruan…".into(),
        UpdateState::Failed => "Pembaruan gagal. Coba lagi…".into(),
        UpdateState::UpToDate => "Stiq sudah versi terbaru".into(),
        UpdateState::WrongPlace => "Pindahkan Stiq ke Applications untuk pembaruan".into(),
    }
}

/// States in which the tray item only informs.
pub fn menu_enabled(s: &UpdateState) -> bool {
    matches!(s, UpdateState::Idle | UpdateState::Available(_) | UpdateState::Failed)
}

pub fn current(app: &AppHandle) -> UpdateState {
    app.state::<AppState>().update.lock().unwrap().clone()
}

fn set(app: &AppHandle, s: UpdateState) {
    *app.state::<AppState>().update.lock().unwrap() = s;
    crate::tray::refresh(app);
}

/// Asks GitHub for a newer release. Automatic checks stay silent when offline or up to date.
pub fn check(app: AppHandle, manual: bool) {
    if manual {
        set(&app, UpdateState::Checking);
    }
    tauri::async_runtime::spawn(async move {
        let found = match app.updater() {
            Ok(u) => u.check().await,
            Err(e) => Err(e),
        };
        let next = match found {
            Ok(Some(update)) => UpdateState::Available(update.version),
            Ok(None) if manual => UpdateState::UpToDate,
            Ok(None) => UpdateState::Idle,
            Err(e) => {
                eprintln!("stiq: gagal memeriksa pembaruan: {e}");
                if manual { UpdateState::Failed } else { return }
            }
        };
        app.state::<AppState>().store.lock().unwrap().set_number(CHECKED_AT, now_ms());
        // A download started meanwhile wins over this result.
        if current(&app) == UpdateState::Downloading {
            return;
        }
        let up_to_date = next == UpdateState::UpToDate;
        set(&app, next);
        if up_to_date {
            tokio_sleep(Duration::from_secs(5)).await;
            if current(&app) == UpdateState::UpToDate {
                set(&app, UpdateState::Idle);
            }
        }
    });
}

async fn tokio_sleep(d: Duration) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

/// Downloads, verifies (updater key) and installs the newer release, then restarts Stiq.
pub fn install(app: AppHandle) {
    let placed = std::env::current_exe().map(|p| install_location_ok(&p)).unwrap_or(false);
    if !placed {
        set(&app, UpdateState::WrongPlace);
        return;
    }
    set(&app, UpdateState::Downloading);
    tauri::async_runtime::spawn(async move {
        let result = match app.updater() {
            Ok(u) => match u.check().await {
                Ok(Some(update)) => update.download_and_install(|_, _| {}, || {}).await,
                Ok(None) => Ok(()),
                Err(e) => Err(e),
            },
            Err(e) => Err(e),
        };
        match result {
            Ok(()) => app.restart(),
            Err(e) => {
                eprintln!("stiq: pembaruan gagal: {e}");
                set(&app, UpdateState::Failed);
            }
        }
    });
}

/// Checks at start and every 6 hours; `should_check` limits real requests to once a day.
pub fn start(app: AppHandle) {
    // A test profile (STIQ_PROFILE) never updates the real app.
    if std::env::var_os("STIQ_PROFILE").is_some() {
        return;
    }
    std::thread::spawn(move || loop {
        let last = app.state::<AppState>().store.lock().unwrap().number(CHECKED_AT);
        if should_check(last, now_ms()) && matches!(current(&app), UpdateState::Idle | UpdateState::Failed) {
            check(app.clone(), false);
        }
        std::thread::sleep(Duration::from_secs(6 * 3600));
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn update_check_runs_once_a_day() {
        assert!(should_check(None, 1_000));
        assert!(!should_check(Some(1_000), 1_000 + 86_399_999));
        assert!(should_check(Some(1_000), 1_000 + 86_400_000));
        assert!(should_check(Some(5_000), 1_000)); // clock moved back
    }

    #[test]
    fn install_location_needs_applications() {
        assert!(install_location_ok(Path::new("/Applications/Stiq.app/Contents/MacOS/app")));
        assert!(install_location_ok(Path::new("/Users/Shared/Applications/Stiq.app/Contents/MacOS/app")));
        assert!(!install_location_ok(Path::new("/private/var/folders/x/T/AppTranslocation/ABC/d/Stiq.app/Contents/MacOS/app")));
        assert!(!install_location_ok(Path::new("/Volumes/Stiq/Stiq.app/Contents/MacOS/app")));
    }

    #[test]
    fn update_menu_label_names_the_state() {
        assert_eq!(update_menu_label(&UpdateState::Idle), "Periksa pembaruan…");
        assert_eq!(update_menu_label(&UpdateState::Checking), "Memeriksa pembaruan…");
        assert_eq!(update_menu_label(&UpdateState::Available("0.1.1".into())), "Perbarui ke 0.1.1…");
        assert_eq!(update_menu_label(&UpdateState::Downloading), "Mengunduh pembaruan…");
        assert_eq!(update_menu_label(&UpdateState::Failed), "Pembaruan gagal. Coba lagi…");
        assert_eq!(update_menu_label(&UpdateState::UpToDate), "Stiq sudah versi terbaru");
        assert_eq!(update_menu_label(&UpdateState::WrongPlace), "Pindahkan Stiq ke Applications untuk pembaruan");
    }
}
