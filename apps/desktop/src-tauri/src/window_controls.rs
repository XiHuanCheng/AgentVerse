use tauri::{
    ipc::CapabilityBuilder, App, AppHandle, Manager, Url, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

pub fn restore(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let result = window.show().and_then(|()| {
        if window.is_minimized()? {
            window.unminimize()?;
        }
        window.set_focus()
    });
    if let Err(error) = result {
        eprintln!("Could not restore the AgentVerse window: {error}");
    }
}

// The launcher is bundled with Tauri. Only the Web server on the exact port
// chosen for this run may also control the native window.
pub fn create(
    app: &App,
    port: Option<u16>,
    close_to_tray: bool,
    workspace: bool,
) -> Result<WebviewWindow, Box<dyn std::error::Error>> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .ok_or("Missing AgentVerse window configuration")?;
    let origin = port
        .map(|port| Url::parse(&format!("http://127.0.0.1:{port}")))
        .transpose()?
        .map(|url| url.origin().ascii_serialization());
    let mut controls = CapabilityBuilder::new("workbench-window")
        .window("main")
        .permission("core:window:allow-minimize")
        .permission("core:window:allow-toggle-maximize")
        .permission("core:window:allow-is-maximized")
        .permission("core:window:allow-close")
        .permission("core:window:allow-start-dragging");
    if let Some(origin) = &origin {
        controls = controls.remote(format!("{origin}/*"));
    }
    app.add_capability(controls)?;
    let script = include_str!("window-controls.js")
        .replace("__CLOSE_TO_TRAY__", &close_to_tray.to_string())
        .replace("__WORKBENCH_ORIGIN__", &serde_json::to_string(&origin)?);
    let mut builder = WebviewWindowBuilder::from_config(app, config)?.initialization_script(script);
    if workspace {
        builder = builder.initialization_script(
            "if (location.origin === 'http://tauri.localhost') window.agentVerseCheckWorkspace = true;",
        );
    }
    let window = builder
        .on_navigation(move |url| allow_navigation(url, origin.as_deref()))
        .build()?;
    if close_to_tray {
        let main = window.clone();
        window.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // The title bar and Alt+F4 both request a native close.
                match main.hide() {
                    Ok(()) => api.prevent_close(),
                    Err(error) => eprintln!("Could not hide the AgentVerse window: {error}"),
                }
            }
        });
    }
    Ok(window)
}

fn allow_navigation(url: &Url, workbench: Option<&str>) -> bool {
    let origin = url.origin().ascii_serialization();
    url.scheme() == "http"
        && (origin == "http://tauri.localhost" || Some(origin.as_str()) == workbench)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn workbench_is_limited_to_the_configured_origin() {
        let allows =
            |url: &str| allow_navigation(&Url::parse(url).unwrap(), Some("http://127.0.0.1:48786"));
        assert!(allows("http://tauri.localhost/index.html"));
        assert!(allows("http://127.0.0.1:48786/"));
        assert!(allows("http://127.0.0.1:48786/data-tasks?thread=1"));
        assert!(!allows("http://127.0.0.1:48787/"));
        assert!(!allows("https://example.org/"));
        assert!(!allows("http://127.0.0.1:48786@example.org/"));
        assert!(!allows("blob:http://127.0.0.1:48786/a"));
        assert!(!allows("data:text/html,hello"));
    }

    #[test]
    fn invalid_dev_port_only_allows_the_launcher() {
        assert!(allow_navigation(
            &Url::parse("http://tauri.localhost/").unwrap(),
            None
        ));
        assert!(!allow_navigation(
            &Url::parse("http://127.0.0.1:3000/").unwrap(),
            None
        ));
    }
}
