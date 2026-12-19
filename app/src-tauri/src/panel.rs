//! Island NSPanel: transparent full-width strip above the menu bar on every Space.
//! Only rects reported by the webview (`data-hit`) receive clicks.

use serde::Deserialize;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, WebviewUrl};
use tauri_nspanel::{tauri_panel, CollectionBehavior, ManagerExt, PanelBuilder, PanelLevel, StyleMask};

tauri_panel! {
    panel!(IslandPanel {
        config: {
            can_become_key_window: true,
            can_become_main_window: false,
            is_floating_panel: true
        }
    })
}

pub const LABEL: &str = "island";
pub const HEIGHT: f64 = 360.0;

#[derive(Clone, Copy, Deserialize, Debug)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    // shortcut: primary monitor only; multi-monitor placement is decided in phase 5.
    let monitor = app.primary_monitor()?.expect("no primary monitor");
    let width = monitor.size().width as f64 / monitor.scale_factor();
    let panel = PanelBuilder::<_, IslandPanel>::new(app, LABEL)
        .url(WebviewUrl::App("island.html".into()))
        .title("Stiq")
        .size(tauri::Size::Logical(tauri::LogicalSize::new(width, HEIGHT)))
        .position(tauri::Position::Logical(tauri::LogicalPosition::new(0.0, 0.0)))
        .level(PanelLevel::Status)
        .style_mask(StyleMask::empty().borderless().nonactivating_panel())
        .collection_behavior(
            CollectionBehavior::new().can_join_all_spaces().stationary().full_screen_auxiliary().ignores_cycle(),
        )
        .floating(true)
        .hides_on_deactivate(false)
        .has_shadow(false)
        .opaque(false)
        .transparent(true)
        .no_activate(true)
        .becomes_key_only_if_needed(true)
        .ignores_mouse_events(true)
        // Tauri's own drop handler would swallow HTML drops; the island reads files and text itself.
        .with_window(|w| w.decorations(false).transparent(true).resizable(false).skip_taskbar(true).disable_drag_drop_handler())
        .build()?;
    panel.show();
    Ok(())
}

/// Index of the monitor that holds the cursor; `primary` if none does.
/// Monitors are (x, y, w, h, scale) in physical pixels, each scaled by its own factor (as tao reports
/// them); the cursor is in physical pixels at the primary monitor's scale. Compared in points.
pub fn pick_monitor(cursor: (f64, f64), primary_scale: f64, monitors: &[(f64, f64, f64, f64, f64)], primary: usize) -> usize {
    let (cx, cy) = (cursor.0 / primary_scale, cursor.1 / primary_scale);
    monitors
        .iter()
        .position(|&(x, y, w, h, s)| cx >= x / s && cx < (x + w) / s && cy >= y / s && cy < (y + h) / s)
        .unwrap_or(primary)
}

/// Moves the island to the top of the monitor under the cursor and returns its logical width.
/// Called by the island before it opens or shows a pill, never while the clothesline is open.
#[tauri::command]
pub fn follow_cursor(app: AppHandle) -> Option<f64> {
    use tauri::{LogicalPosition, LogicalSize, Manager};
    let monitors = app.available_monitors().ok().filter(|m| !m.is_empty())?;
    let rect = |m: &tauri::Monitor| {
        (m.position().x as f64, m.position().y as f64, m.size().width as f64, m.size().height as f64, m.scale_factor())
    };
    let rects: Vec<_> = monitors.iter().map(rect).collect();
    let main = app.primary_monitor().ok().flatten();
    let primary = main.as_ref().and_then(|p| rects.iter().position(|r| *r == rect(p))).unwrap_or(0);
    let primary_scale = main.map(|p| p.scale_factor()).unwrap_or(1.0);
    let cursor = app.cursor_position().map(|c| (c.x, c.y)).unwrap_or((f64::NAN, f64::NAN));
    let (x, y, w, _, s) = rects[pick_monitor(cursor, primary_scale, &rects, primary)];
    let win = app.get_webview_window(LABEL)?;
    // Logical units: tao converts physical ones with the window's current scale, not the target's.
    let _ = win.set_position(LogicalPosition::new(x / s, y / s));
    let _ = win.set_size(LogicalSize::new(w / s, HEIGHT));
    Some(w / s)
}

/// Polls the cursor every 30 ms and lets clicks through unless it is over a hit rect.
pub fn start_click_through(app: AppHandle, regions: Arc<Mutex<Vec<HitRect>>>) {
    let last: Arc<Mutex<Option<bool>>> = Arc::new(Mutex::new(None));
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(30));
        let (regions, app2, last) = (regions.clone(), app.clone(), last.clone());
        let _ = app.run_on_main_thread(move || {
            let Ok(panel) = app2.get_webview_panel(LABEL) else { return };
            let frame = panel.as_panel().frame();
            let mouse = objc2_app_kit::NSEvent::mouseLocation();
            // AppKit uses a bottom-left origin; the webview uses top-left.
            let lx = mouse.x - frame.origin.x;
            let ly = frame.origin.y + frame.size.height - mouse.y;
            let inside = regions
                .lock()
                .unwrap()
                .iter()
                .any(|r| lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h);
            let mut last = last.lock().unwrap();
            if *last != Some(inside) {
                *last = Some(inside);
                panel.set_ignores_mouse_events(!inside);
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn panel_goes_to_the_cursor_monitor_or_falls_back_to_primary() {
        let m = [(0.0, 0.0, 2880.0, 1800.0, 1.0), (2880.0, -200.0, 3840.0, 2160.0, 1.0)];
        assert_eq!(pick_monitor((3000.0, 100.0), 1.0, &m, 0), 1);
        assert_eq!(pick_monitor((10.0, 10.0), 1.0, &m, 0), 0);
        assert_eq!(pick_monitor((-500.0, 5000.0), 1.0, &m, 0), 0);
        assert_eq!(pick_monitor((10.0, 10.0), 1.0, &[], 0), 0);
    }

    #[test]
    fn panel_finds_the_cursor_monitor_when_scales_differ() {
        // 2x MacBook (1512x982 points) as primary; 1x display (1920x1080) to its right.
        // Monitor origins are scaled by their own factor; the cursor by the primary's.
        let m = [(0.0, 0.0, 3024.0, 1964.0, 2.0), (1512.0, 0.0, 1920.0, 1080.0, 1.0)];
        assert_eq!(pick_monitor((4000.0, 200.0), 2.0, &m, 0), 1); // cursor at (2000, 100) points
        assert_eq!(pick_monitor((2000.0, 200.0), 2.0, &m, 0), 0); // cursor at (1000, 100) points
    }
}
