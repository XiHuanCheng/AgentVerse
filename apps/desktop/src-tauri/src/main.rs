#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod payload;
mod runtime;

use std::{sync::Arc, thread};
use tauri::{LogicalSize, Manager, PhysicalPosition, PhysicalSize, RunEvent, WebviewWindow};

fn main() {
    let services = Arc::new(runtime::Services::default());
    let startup_services = Arc::clone(&services);

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(move |app| {
            let window = app
                .get_webview_window("main")
                .ok_or("The DataLab window could not be created")?;
            let resources = app.path().resource_dir()?;
            let data_dir = app.path().app_local_data_dir()?;
            if let Err(error) = fit_workbench_window(&window) {
                eprintln!("Could not fit the DataLab window: {error}");
            }
            window.show()?;

            thread::spawn(move || {
                let destination =
                    if cfg!(debug_assertions) && !resources.join(payload::ARCHIVE).is_file() {
                        dev_destination()
                    } else {
                        payload::prepare(&startup_services, &resources, &data_dir)
                            .and_then(|runtime_dir| startup_services.start(&runtime_dir, &data_dir))
                    };
                if let Err(error) = destination.and_then(|url| navigate(&window, &url)) {
                    startup_services.stop();
                    show_startup_error(&window, &error);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Could not initialize DataLab");

    app.run(move |_, event| {
        if matches!(event, RunEvent::Exit) {
            services.stop();
        }
    });
}

fn fit_workbench_window(window: &WebviewWindow) -> tauri::Result<()> {
    let monitor = match window.current_monitor()? {
        Some(monitor) => monitor,
        None => match window.primary_monitor()? {
            Some(monitor) => monitor,
            None => return Ok(()),
        },
    };
    let work_area = monitor.work_area();
    let inner = window.inner_size()?;
    let outer = window.outer_size()?;

    // Tauri resizes the client area, but the whole decorated window must fit.
    let frame_width = outer.width.saturating_sub(inner.width);
    let frame_height = outer.height.saturating_sub(inner.height);
    let max_inner_size = PhysicalSize::new(
        work_area.size.width.saturating_sub(frame_width).max(1),
        work_area.size.height.saturating_sub(frame_height).max(1),
    );

    if let Some(config) = window
        .app_handle()
        .config()
        .app
        .windows
        .iter()
        .find(|config| config.label == window.label())
    {
        let min_size = LogicalSize::new(
            config.min_width.unwrap_or_default(),
            config.min_height.unwrap_or_default(),
        )
        .to_physical::<u32>(monitor.scale_factor());
        if min_size.width > max_inner_size.width || min_size.height > max_inner_size.height {
            window.set_min_size(Some(PhysicalSize::new(
                min_size.width.min(max_inner_size.width),
                min_size.height.min(max_inner_size.height),
            )))?;
        }
    }

    if inner.width > max_inner_size.width || inner.height > max_inner_size.height {
        window.set_size(PhysicalSize::new(
            inner.width.min(max_inner_size.width),
            inner.height.min(max_inner_size.height),
        ))?;
    }
    let outer = window.outer_size()?;
    window.set_position(PhysicalPosition::new(
        work_area.position.x + (work_area.size.width.saturating_sub(outer.width) / 2) as i32,
        work_area.position.y + (work_area.size.height.saturating_sub(outer.height) / 2) as i32,
    ))
}

fn dev_destination() -> Result<String, String> {
    let port = match std::env::var("DATAFOUNDRY_DESKTOP_WEB_PORT") {
        Ok(value) => value
            .parse::<u16>()
            .ok()
            .filter(|port| *port > 0)
            .ok_or_else(|| "DATAFOUNDRY_DESKTOP_WEB_PORT must be a valid port.".to_owned())?,
        Err(_) => 3000,
    };
    runtime::wait_for_web(port).map_err(|error| {
        format!("{error}\nRun npm run dev in the project repository, then reopen the desktop app.")
    })?;
    Ok(format!("http://127.0.0.1:{port}/data-tasks"))
}

fn navigate(window: &WebviewWindow, url: &str) -> Result<(), String> {
    let url = url
        .parse()
        .map_err(|error| format!("Invalid workbench URL: {error}"))?;
    window.navigate(url).map_err(|error| error.to_string())
}

fn show_startup_error(window: &WebviewWindow, error: &str) {
    eprintln!("{error}");
    if let Ok(message) = serde_json::to_string(error) {
        let _ = window.eval(format!(
            "window.dataLabStartupError = {message}; window.dispatchEvent(new Event('startup-error'));"
        ));
    }
}
