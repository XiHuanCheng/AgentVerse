//! Optional developer binding for a packaged desktop. The installation owns
//! the opt-in file. Neither the web app nor the user data directory selects a
//! workspace or an executable.
use crate::{payload, runtime};
use std::{
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
};

const CONFIG: &str = "local-workspace.json";
const SCRIPT: &str = "apps/desktop/local-workspace.mjs";
const LIVE: &str = ".cache/desktop-live/runtime";

pub fn configured(resources: &Path) -> bool {
    // An unreadable or broken binding needs an actionable startup error.
    !matches!(fs::symlink_metadata(resources.join(CONFIG)), Err(e) if e.kind() == io::ErrorKind::NotFound)
}

pub fn prepare(
    services: &runtime::Services,
    resources: &Path,
    base: &Path,
    data: &Path,
) -> Result<PathBuf, String> {
    let logs = data.join("logs");
    let log_path = logs.join("workspace-build.log");
    let mut log = fs::create_dir_all(&logs)
        .and_then(|()| File::create(&log_path))
        .map_err(|e| format!("Could not open {}: {e}", log_path.display()))?;
    run(services, resources, base, data, &log).map_err(|error| {
        let _ = writeln!(log, "\n{error}");
        format!("本地工作台更新失败。{error}\n日志文件 {}", log_path.display())
    })
}

fn run(
    services: &runtime::Services,
    resources: &Path,
    base: &Path,
    data: &Path,
    log: &File,
) -> Result<PathBuf, String> {
    let path = resources.join(CONFIG);
    let text = fs::read_to_string(&path)
        .map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    let config = serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}'))
        .map_err(|e| format!("Invalid {CONFIG}: {e}"))?;
    let root = config.get("root").and_then(|item| item.as_str())
        .map(Path::new).filter(|item| item.is_absolute())
        .ok_or("Set root in local-workspace.json to the absolute project directory.")?;
    let script = root.join(SCRIPT);
    if !script.is_file() || canonical(&script)? != canonical(root)?.join(SCRIPT) {
        return Err(format!("Missing or redirected workspace builder {}", script.display()));
    }

    let staging = tempfile::Builder::new().prefix("workspace-").tempdir_in(data)
        .map_err(|e| format!("Could not prepare the workspace output directory: {e}"))?;
    let output = staging.path().join("workspace-output.txt");
    let stream = || log.try_clone().map_err(|e| format!("Could not open the build log: {e}"));
    let mut command = runtime::node_command(&base.join("node.exe"), root);
    command
        .arg(script)
        .arg("--base").arg(base)
        .arg("--data").arg(data)
        .arg("--output").arg(&output)
        .env_remove("AV_AMAZON_POSTGRES_URL")
        .env_remove("AV_POSTGRES_URL")
        .env_remove("LLM_API_KEY")
        .env_remove("WORKBUDDY_MODEL_CONFIG")
        .stdout(stream()?)
        .stderr(stream()?);
    let _staging = services.run_startup_job(command, staging, "local workspace builder")?;
    let result = fs::read_to_string(output)
        .map_err(|e| format!("Could not read the workspace build result: {e}"))?;
    select_runtime(base, root, result.trim_start_matches('\u{feff}').trim())
}

fn canonical(path: &Path) -> Result<PathBuf, String> {
    path.canonicalize().map_err(|e| format!("Could not resolve {}: {e}", path.display()))
}

fn select_runtime(base: &Path, root: &Path, result: &str) -> Result<PathBuf, String> {
    let candidate = Path::new(result);
    if !candidate.is_absolute() {
        return Err("Expected an absolute runtime directory from the workspace builder.".into());
    }
    // Compare resolved paths (including Windows junctions), but pass regular
    // DOS paths to Node. Only the original runtime or this exact cache is valid.
    let resolved = canonical(candidate)?;
    let chosen = if resolved == canonical(base)? {
        base.to_owned()
    } else if resolved == canonical(root)?.join(LIVE) {
        root.join(LIVE)
    } else {
        return Err("The returned directory is outside the allowed runtime locations.".into());
    };
    if !payload::runtime_is_complete(&chosen) || !chosen.join("apps/web/.next/BUILD_ID").is_file() {
        return Err(format!("Incomplete workspace runtime {}", chosen.display()));
    }
    Ok(chosen)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(path: &Path) {
        for file in [".datafoundry-runtime", "node.exe", "apps/api/dist/index.js", "web-server.js", "apps/web/.next/BUILD_ID"] {
            let entry = path.join(file);
            fs::create_dir_all(entry.parent().unwrap()).unwrap();
            fs::write(entry, "test").unwrap();
        }
    }

    #[test]
    fn missing_binding_leaves_release_mode_unchanged_but_invalid_config_fails_closed() {
        let parent = tempfile::tempdir().unwrap();
        let data = parent.path();
        assert!(!configured(data));
        fs::write(data.join(CONFIG), r#"{"root":"../untrusted"}"#).unwrap();
        assert!(configured(data));
        let err = prepare(&runtime::Services::default(), data, data, data).unwrap_err();
        assert!(err.contains("absolute project directory"));
        assert!(err.contains("workspace-build.log"));
        assert!(data.join("logs/workspace-build.log").is_file());
    }

    #[test]
    fn validates_only_complete_base_or_exact_workspace_runtime() {
        let parent = tempfile::tempdir().unwrap();
        let base = parent.path().join("bundled runtime");
        let root = parent.path().join("工作目录");
        let live = root.join(LIVE);
        let other = root.join(".cache/desktop-live/runtime-old");
        fixture(&base);
        fixture(&other);
        let select = |path: &Path| select_runtime(&base, &root, path.to_str().unwrap());
        assert_eq!(select(&base).unwrap(), base);
        assert!(select(&other).is_err());
        assert!(select(Path::new(LIVE)).is_err());
        fs::create_dir_all(&live).unwrap();
        assert!(select(&live).is_err());
        fixture(&live);
        assert_eq!(select(&live.canonicalize().unwrap()).unwrap(), live);
        assert!(select(&live.join("../runtime-old")).is_err());
    }
}
