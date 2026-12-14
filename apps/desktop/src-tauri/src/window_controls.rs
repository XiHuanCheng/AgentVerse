use tauri::{ipc::CapabilityBuilder, App, Manager, Url, WebviewWindow, WebviewWindowBuilder};

// The launcher is bundled with Tauri. Only the Web server on the exact port
// chosen for this run may also control the native window.
pub fn create(app: &App, port: Option<u16>) -> Result<WebviewWindow, Box<dyn std::error::Error>> {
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
        .replace("__WORKBENCH_ORIGIN__", &serde_json::to_string(&origin)?);
    Ok(WebviewWindowBuilder::from_config(app, config)?
        .initialization_script(script)
        .on_navigation(move |url| allow_navigation(url, origin.as_deref()))
        .build()?)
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
