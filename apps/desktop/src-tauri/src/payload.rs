use std::{
    fs,
    path::{Path, PathBuf},
};

use crate::runtime::Services;

pub const ARCHIVE: &str = "runtime.tar.gz";
const MARKER: &str = ".datafoundry-runtime";

pub fn prepare(services: &Services, resources: &Path, data_dir: &Path) -> Result<PathBuf, String> {
    let id_path = resources.join("runtime-id.txt");
    let id = fs::read_to_string(&id_path)
        .map_err(|error| format!("Could not read {}: {error}", id_path.display()))?;
    let id = id.trim();
    if id.len() != 64 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("The bundled runtime has an invalid identifier.".into());
    }

    let cache = data_dir.join("runtime-cache");
    let destination = cache.join(&id[..24]);
    if destination.join(MARKER).is_file() {
        if runtime_is_complete(&destination) {
            return Ok(destination);
        }
        fs::remove_dir_all(&destination)
            .map_err(|error| format!("Could not rebuild {}: {error}", destination.display()))?;
    }
    fs::create_dir_all(&cache)
        .map_err(|error| format!("Could not create {}: {error}", cache.display()))?;
    let staging = tempfile::Builder::new()
        .prefix("unpack-")
        .tempdir_in(&cache)
        .map_err(|error| format!("Could not prepare the local runtime directory: {error}"))?;
    let archive = resources.join(ARCHIVE);
    let staging = extract(services, &archive, staging, &data_dir.join("logs"))?;
    if !runtime_is_complete(staging.path()) {
        return Err("The bundled runtime is incomplete.".into());
    }
    fs::rename(staging.path(), &destination).map_err(|error| {
        format!(
            "Could not install the local runtime at {}: {error}",
            destination.display()
        )
    })?;
    Ok(destination)
}

pub(crate) fn runtime_is_complete(directory: &Path) -> bool {
    [
        MARKER,
        "node.exe",
        "apps/api/dist/index.js",
        "web-server.js",
    ]
    .iter()
    .all(|name| directory.join(name).is_file())
}

#[cfg(windows)]
fn extract(
    services: &Services,
    archive: &Path,
    staging: tempfile::TempDir,
    logs: &Path,
) -> Result<tempfile::TempDir, String> {
    use std::{
        os::windows::process::CommandExt,
        process::{Command, Stdio},
    };

    let windows = std::env::var_os("SystemRoot").ok_or("Missing Windows system directory")?;
    let tar = PathBuf::from(windows).join("System32/tar.exe");
    fs::create_dir_all(logs)
        .map_err(|error| format!("Could not create {}: {error}", logs.display()))?;
    let log = logs.join("runtime-unpack.log");
    let stderr = fs::File::create(&log)
        .map_err(|error| format!("Could not open {}: {error}", log.display()))?;
    let mut command = Command::new(tar);
    command
        .arg("-xf")
        .arg(archive)
        .arg("-C")
        .arg(staging.path())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::from(stderr))
        .creation_flags(windows_sys::Win32::System::Threading::CREATE_NO_WINDOW);
    services
        .run_startup_job(command, staging, "runtime extractor")
        .map_err(|error| format!("{error}\nExtraction log: {}", log.display()))
}

#[cfg(not(windows))]
fn extract(
    _: &Services,
    _: &Path,
    _: tempfile::TempDir,
    _: &Path,
) -> Result<tempfile::TempDir, String> {
    Err("The bundled AgentVerse runtime requires Windows.".into())
}
