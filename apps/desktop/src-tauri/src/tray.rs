use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App,
};

use crate::window_controls;

pub fn install(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let icon = app.default_window_icon().ok_or("Missing AgentVerse icon")?;
    let open = MenuItem::with_id(app, "tray.open", "打开 AgentVerse", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "tray.quit", "退出 AgentVerse", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &separator, &quit])?;

    TrayIconBuilder::with_id("agentverse")
        .icon(icon.clone())
        .tooltip("AgentVerse")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                window_controls::restore(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray.open" => window_controls::restore(app),
            // Bypass the window close request. RunEvent::Exit stops our child services.
            "tray.quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}
