//! My Notes desktop shell (Windows).
//!
//! - Tray icon: click to open, menu with Open / Quick capture / Quit.
//! - Closing the main window hides it to the tray (Quit from the tray menu to exit).
//! - Ctrl+Shift+Space anywhere in Windows toggles a small, centred quick-capture window.
//! - Optional start with Windows (autostart plugin); then the app starts hidden in the tray.
//! - A second launch just brings the running app to the front (single instance).
//! - Updates itself from https://dbnotes-app.vercel.app/updates/latest.json (signed).

use tauri::{
    AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

const CAPTURE_SHORTCUT: &str = "ctrl+shift+space";
/// Passed by the autostart entry so the app starts quietly in the tray.
const MINIMIZED_FLAG: &str = "--minimized";

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_capture(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("capture") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.center();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder
            // Must be registered first.
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec![MINIMIZED_FLAG]),
            ))
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            // Updates: checked and installed from the web app (src/lib/appUpdate.ts).
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_process::init());
    }

    // Reminder notifications (Windows toast).
    builder = builder.plugin(tauri_plugin_notification::init());

    builder
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            // ---------------------------------------------------------- tray
            let open = MenuItem::with_id(app, "open", "Open My Notes", true, None::<&str>)?;
            let capture = MenuItem::with_id(
                app,
                "capture",
                "Quick capture (Ctrl+Shift+Space)",
                true,
                None::<&str>,
            )?;
            let quit = MenuItem::with_id(app, "quit", "Quit My Notes", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&open, &capture, &separator, &quit])?;

            let mut tray = TrayIconBuilder::with_id("main-tray")
                .tooltip("My Notes")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "capture" => toggle_capture(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // ---------------------------------------------------------- quick capture window
            WebviewWindowBuilder::new(app, "capture", WebviewUrl::App("index.html".into()))
                .title("My Notes: Quick capture")
                .inner_size(640.0, 400.0)
                .resizable(false)
                .maximizable(false)
                .minimizable(false)
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible(false)
                .center()
                .build()?;

            // ---------------------------------------------------------- global shortcut
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
                let result = app.global_shortcut().on_shortcut(
                    CAPTURE_SHORTCUT,
                    |app, _shortcut, event| {
                        if event.state == ShortcutState::Pressed {
                            toggle_capture(app);
                        }
                    },
                );
                if let Err(err) = result {
                    // Another program may own the shortcut; the app still works without it.
                    log::warn!("Could not register {CAPTURE_SHORTCUT}: {err}");
                }
            }

            // Started by Windows at login -> stay in the tray. Otherwise show the window.
            if !std::env::args().any(|a| a == MINIMIZED_FLAG) {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing a window only hides it; "Quit" in the tray menu exits.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running My Notes");
}
