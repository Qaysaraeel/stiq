//! First-run window: welcome, capture switches, try it now.

use crate::commands::{set_autostart, AppState};
use tauri::{AppHandle, Emitter, Manager, TitleBarStyle, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "onboarding";

/// Opens the onboarding window, or brings it forward if it is already open.
pub fn show(app: &AppHandle) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window(LABEL) {
        return w.set_focus();
    }
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("onboarding.html".into()))
        .title("Selamat datang di Stiq")
        .inner_size(520.0, 480.0)
        .resizable(false)
        .maximizable(false)
        .center()
        .title_bar_style(TitleBarStyle::Overlay)
        .hidden_title(true)
        .build()?;
    // Stiq has no Dock icon, so the window must take focus itself.
    w.set_focus()
}

/// Marks onboarding done, applies the login choice, then shows the clothesline.
#[tauri::command]
pub fn finish_onboarding(autostart: bool, app: AppHandle) {
    app.state::<AppState>().store.lock().unwrap().set_flag("onboarded", true);
    set_autostart(&app, autostart);
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.close();
    }
    let _ = app.emit("toggle-jemuran", ());
}
