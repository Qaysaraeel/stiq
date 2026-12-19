//! Whether each capture source is off, on, or blocked by macOS permissions.

use crate::capture::{screenshot_dir, ShotMsg};
use crate::commands::AppState;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::mpsc::{Receiver, Sender};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Access {
    Off,
    On,
    Denied,
}

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
pub struct AccessState {
    pub shots: Access,
    pub clip: Access,
}

pub fn access_of(enabled: bool, allowed: bool) -> Access {
    match (enabled, allowed) {
        (false, _) => Access::Off,
        (true, true) => Access::On,
        (true, false) => Access::Denied,
    }
}

/// Reading the folder is what makes macOS ask for Desktop access: call it off the UI thread.
pub fn dir_readable(dir: &Path) -> bool {
    std::fs::read_dir(dir).is_ok()
}

/// False only when the user set Stiq to "never" read the pasteboard.
#[derive(Debug)]
pub enum WatchAction {
    Keep,
    Start(PathBuf),
    Stop,
}

/// What the screenshot watcher should do, given what it watches now.
pub fn next_watch(prev: Option<&Path>, shots: Access, dir: &Path) -> WatchAction {
    match (shots, prev) {
        (Access::On, Some(p)) if p == dir => WatchAction::Keep,
        (Access::On, _) => WatchAction::Start(dir.to_path_buf()),
        (_, Some(_)) => WatchAction::Stop,
        (_, None) => WatchAction::Keep,
    }
}

/// A screenshot is new if made within 30 s; older files that get renamed or edited are not captures.
pub fn is_fresh(created: SystemTime, now: SystemTime) -> bool {
    now.duration_since(created).map_or(true, |age| age <= Duration::from_secs(30))
}

/// Current state. The screenshot folder is only read once the user turned that source on.
pub fn compute(app: &AppHandle) -> (AccessState, PathBuf) {
    let st = app.state::<AppState>();
    let (shots_on, clip_on) = (st.shots_on.load(Ordering::Relaxed), st.clip_on.load(Ordering::Relaxed));
    let dir = screenshot_dir();
    let shots = access_of(shots_on, shots_on && dir_readable(&dir));
    let clip = access_of(clip_on, clip_on && clipboard_allowed());
    (AccessState { shots, clip }, dir)
}

/// Stores and announces a new state if it changed.
pub fn publish(app: &AppHandle, s: AccessState) {
    let changed = {
        let st = app.state::<AppState>();
        let mut cur = st.access.lock().unwrap();
        std::mem::replace(&mut *cur, s) != s
    };
    // Lock released first: rebuilding the menu waits on the main thread, which may want this lock.
    if changed {
        let _ = app.emit("access-changed", s);
        crate::tray::show_access(app, s);
    }
}

/// Every 5 s, or at once when poked, re-checks permissions and steers the screenshot watcher.
pub fn start_monitor(app: AppHandle, poke: Receiver<()>, shots: Sender<ShotMsg>) {
    std::thread::spawn(move || {
        let mut watching: Option<PathBuf> = None;
        loop {
            let (s, dir) = compute(&app);
            match next_watch(watching.as_deref(), s.shots, &dir) {
                WatchAction::Keep => {}
                WatchAction::Start(p) => {
                    let _ = shots.send(ShotMsg::Watch(Some(p.clone())));
                    watching = Some(p);
                }
                WatchAction::Stop => {
                    let _ = shots.send(ShotMsg::Watch(None));
                    watching = None;
                }
            }
            publish(&app, s);
            let _ = poke.recv_timeout(Duration::from_secs(5));
        }
    });
}

/// False only when the user set Stiq to "never" read the pasteboard.
#[cfg(target_os = "macos")]
pub fn clipboard_allowed() -> bool {
    use objc2::{runtime::NSObjectProtocol, sel};
    use objc2_app_kit::{NSPasteboard, NSPasteboardAccessBehavior};
    let pb = NSPasteboard::generalPasteboard();
    // accessBehavior is new in macOS 15.4; older systems have no per-app pasteboard setting.
    !pb.respondsToSelector(sel!(accessBehavior)) || pb.accessBehavior() != NSPasteboardAccessBehavior::AlwaysDeny
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};

    #[test]
    fn access_follows_switch_then_permission() {
        assert_eq!(access_of(false, false), Access::Off);
        assert_eq!(access_of(true, true), Access::On);
        assert_eq!(access_of(true, false), Access::Denied);
    }

    #[test]
    fn watch_starts_only_when_shots_are_on() {
        let d = Path::new("/x/Desktop");
        assert!(matches!(next_watch(None, Access::Off, d), WatchAction::Keep));
        assert!(matches!(next_watch(None, Access::Denied, d), WatchAction::Keep));
        assert!(matches!(next_watch(None, Access::On, d), WatchAction::Start(p) if p == d));
        assert!(matches!(next_watch(Some(d), Access::Off, d), WatchAction::Stop));
    }

    #[test]
    fn dir_change_restarts_watch() {
        let (a, b) = (Path::new("/x/Desktop"), Path::new("/x/Shots"));
        assert!(matches!(next_watch(Some(a), Access::On, a), WatchAction::Keep));
        assert!(matches!(next_watch(Some(a), Access::On, b), WatchAction::Start(p) if p == b));
    }

    #[test]
    fn monitor_turns_denied_into_on_when_access_returns() {
        assert_eq!(access_of(true, false), Access::Denied);
        assert!(matches!(next_watch(None, access_of(true, true), Path::new("/d")), WatchAction::Start(_)));
    }

    #[test]
    fn only_fresh_files_are_captured() {
        let now = SystemTime::now();
        assert!(is_fresh(now - Duration::from_secs(5), now));
        assert!(!is_fresh(now - Duration::from_secs(31), now));
        assert!(is_fresh(now + Duration::from_secs(1), now)); // jam file sedikit di depan
    }

    #[test]
    fn unreadable_dir_is_denied() {
        use std::os::unix::fs::PermissionsExt;
        let d = std::env::temp_dir().join(format!("stiq-acc-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        assert!(dir_readable(&d));
        std::fs::set_permissions(&d, std::fs::Permissions::from_mode(0o000)).unwrap();
        assert!(!dir_readable(&d));
        std::fs::set_permissions(&d, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(!dir_readable(&d.join("tidak-ada")));
    }
}
