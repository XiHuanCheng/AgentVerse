use std::{
    fs::{self, File, OpenOptions},
    io::{self, BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream},
    path::{self, Path},
    process::{Child, Command, Stdio},
    sync::{Mutex, MutexGuard},
    thread,
    time::{Duration, Instant},
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub const WEB_PORT: u16 = 48786;
const API_PORT: u16 = 48787;
const WEB_STATUS_PATH: &str = "/api/v1/auth/status";
const STARTUP_TIMEOUT: Duration = Duration::from_secs(180);
const PROBE_INTERVAL: Duration = Duration::from_millis(200);
const PROBE_TIMEOUT: Duration = Duration::from_millis(500);

#[derive(Default)]
pub struct Services {
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    stopping: bool,
    children: Option<Children>,
    preparing: Option<(Child, tempfile::TempDir)>,
}

struct Children {
    api: Child,
    web: Child,
}

impl Children {
    fn ids(&self) -> (u32, u32) {
        (self.api.id(), self.web.id())
    }

    fn stop(mut self) {
        terminate(&mut self.web);
        terminate(&mut self.api);
    }
}

impl Services {
    pub fn start(&self, runtime: &Path, data_dir: &Path, workspace: bool) -> Result<String, String> {
        let runtime = path::absolute(runtime).map_err(|error| error.to_string())?;
        let data_dir = path::absolute(data_dir).map_err(|error| error.to_string())?;
        let logs = data_dir.join("logs");
        let web_origin = format!("http://127.0.0.1:{WEB_PORT}");
        let result = self
            .start_children(&runtime, &data_dir, &web_origin, workspace)
            .and_then(|ids| {
                let result = self.wait_for_services(ids);
                if result.is_err() {
                    // Keep the state locked until cleanup finishes so app exit can
                    // wait for this attempt to finish terminating its children.
                    let mut state = self.state();
                    if state.children.as_ref().map(Children::ids) == Some(ids) {
                        if let Some(children) = state.children.take() {
                            children.stop();
                        }
                    }
                }
                result
            });

        result
            .map(|()| format!("{web_origin}/"))
            .map_err(|error| format!("{error}\nService logs: {}", logs.display()))
    }

    pub fn stop(&self) {
        let mut state = self.state();
        state.stopping = true;
        if let Some((mut child, staging)) = state.preparing.take() {
            // Builders can own additional TypeScript and Next.js workers.
            #[cfg(windows)]
            if matches!(child.try_wait(), Ok(None)) {
                if let Some(directory) = std::env::var_os("SystemRoot") {
                    let _ = Command::new(Path::new(&directory).join("System32/taskkill.exe"))
                        .args(["/PID", &child.id().to_string(), "/T", "/F"])
                        .creation_flags(windows_sys::Win32::System::Threading::CREATE_NO_WINDOW)
                        .stdout(Stdio::null())
                        .stderr(Stdio::null())
                        .status();
                }
            }
            terminate(&mut child);
            drop(staging);
        }
        if let Some(children) = state.children.take() {
            children.stop();
        }
    }

    pub fn run_startup_job(
        &self,
        mut command: Command,
        staging: tempfile::TempDir,
        name: &str,
    ) -> Result<tempfile::TempDir, String> {
        {
            let mut state = self.state();
            if state.stopping {
                return Err("AgentVerse is closing.".into());
            }
            let child = command
                .spawn()
                .map_err(|error| format!("Could not start the {name}: {error}"))?;
            state.preparing = Some((child, staging));
        }
        loop {
            {
                let mut state = self.state();
                let (child, _) = state.preparing.as_mut().ok_or("AgentVerse is closing.")?;
                if let Some(status) = child
                    .try_wait()
                    .map_err(|error| format!("Could not check the {name}: {error}"))?
                {
                    let (_, staging) = state.preparing.take().expect("Startup job is tracked");
                    return if status.success() {
                        Ok(staging)
                    } else {
                        Err(format!("The {name} exited with {status}."))
                    };
                }
            }
            thread::sleep(PROBE_INTERVAL);
        }
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn start_children(
        &self,
        runtime: &Path,
        data_dir: &Path,
        web_origin: &str,
        workspace: bool,
    ) -> Result<(u32, u32), String> {
        let mut state = self.state();
        if state.stopping {
            return Err("AgentVerse is closing.".into());
        }
        if state.children.is_some() {
            return Err("The AgentVerse services have already started.".into());
        }

        let node = runtime.join("node.exe");
        let api_entry = runtime.join("apps/api/dist/index.js");
        let web_entry = runtime.join("web-server.js");
        for file in [&node, &api_entry, &web_entry] {
            if !file.is_file() {
                return Err(format!(
                    "The AgentVerse runtime is missing {}.",
                    file.display()
                ));
            }
        }

        for port in [API_PORT, WEB_PORT] {
            TcpListener::bind(loopback(port)).map_err(|error| {
                format!("AgentVerse could not reserve local port {port}: {error}")
            })?;
        }

        let logs = data_dir.join("logs");
        fs::create_dir_all(&logs)
            .map_err(|error| format!("Could not create {}: {error}", logs.display()))?;
        let secrets = load_or_create_secrets(data_dir)?;
        let storage = data_dir.join("storage");

        let mut api_command = node_command(&node, data_dir);
        let amazon_config = data_dir.join("desktop-amazon.env");
        if workspace && amazon_config.is_file() {
            let mut option = std::ffi::OsString::from("--env-file=");
            option.push(&amazon_config);
            api_command.arg(option);
        }
        api_command.arg(&api_entry);
        // Opt-in is local to this Windows user. Only the API ever sees the model file.
        if data_dir.join("use-workbuddy-model").is_file()
            && std::env::var_os("WORKBUDDY_MODEL_CONFIG").is_none()
            && std::env::var_os("LLM_API_KEY").is_none()
        {
            if let Some(path) = std::env::var_os("USERPROFILE")
                .map(|home| Path::new(&home).join(".workbuddy").join("models.json"))
                .filter(|path| path.is_file())
            {
                api_command.env("WORKBUDDY_MODEL_CONFIG", path);
            }
        }
        api_command
            .env("API_HOST", "127.0.0.1")
            .env("API_PORT", API_PORT.to_string())
            .env("STORAGE_ROOT_DIR", &storage)
            .env("WORKSPACE_ROOT", storage.join("workspaces"))
            .env(
                "METADATA_DB_PATH",
                storage.join("metadata/workbench.sqlite"),
            )
            .env(
                "MASTRA_STORAGE_PATH",
                storage.join("mastra/agent-state.sqlite"),
            )
            .env("FILE_ASSET_STORAGE_ROOT", storage.join("files"))
            .env("AUTH_PUBLIC_BASE_URL", web_origin)
            .env("AUTH_REGISTRATION_MODE", "open")
            .env("AUTH_EMAIL_DELIVERY", "test")
            .env("AUTH_SESSION_SECRET", &secrets.session)
            .env("SECRET_MASTER_KEY", &secrets.credentials);

        let mut web_command = node_command(&node, runtime);
        web_command
            .arg(&web_entry)
            .env("HOSTNAME", "127.0.0.1")
            .env("PORT", WEB_PORT.to_string())
            .env("API_PROXY_TARGET", format!("http://127.0.0.1:{API_PORT}"))
            .env_remove("LLM_API_KEY")
            .env_remove("AV_AMAZON_POSTGRES_URL")
            .env_remove("WORKBUDDY_MODEL_CONFIG")
            .env_remove("DEEPSEEK_API_KEY");

        let mut api = spawn_logged(api_command, &logs.join("api.log"))?;
        let web = match spawn_logged(web_command, &logs.join("web.log")) {
            Ok(web) => web,
            Err(error) => {
                terminate(&mut api);
                return Err(error);
            }
        };
        let children = Children { api, web };
        let ids = children.ids();
        state.children = Some(children);
        Ok(ids)
    }

    fn wait_for_services(&self, ids: (u32, u32)) -> Result<(), String> {
        let deadline = Instant::now() + STARTUP_TIMEOUT;
        while Instant::now() < deadline {
            self.check_children(ids)?;
            if owns_listeners(ids)?
                && http_ok(API_PORT, "/ready")
                && http_ok(WEB_PORT, WEB_STATUS_PATH)
            {
                self.check_children(ids)?;
                if owns_listeners(ids)? {
                    return Ok(());
                }
            }
            thread::sleep(PROBE_INTERVAL);
        }
        Err(format!(
            "The AgentVerse services did not become ready within {} seconds.",
            STARTUP_TIMEOUT.as_secs()
        ))
    }

    fn check_children(&self, ids: (u32, u32)) -> Result<(), String> {
        let mut state = self.state();
        let children = state
            .children
            .as_mut()
            .filter(|children| children.ids() == ids)
            .ok_or("AgentVerse is closing.")?;

        for (name, child) in [("API", &mut children.api), ("Web", &mut children.web)] {
            let status = child.try_wait().map_err(|error| {
                format!("Could not check the AgentVerse {name} service: {error}")
            })?;
            if let Some(status) = status {
                return Err(format!(
                    "The AgentVerse {name} service exited during startup ({status})."
                ));
            }
        }
        Ok(())
    }
}

pub fn wait_for_web(port: u16) -> Result<(), String> {
    let deadline = Instant::now() + STARTUP_TIMEOUT;
    while Instant::now() < deadline {
        if http_ok(port, WEB_STATUS_PATH) {
            return Ok(());
        }
        thread::sleep(PROBE_INTERVAL);
    }
    Err(format!(
        "The local AgentVerse web service on port {port} did not become ready."
    ))
}

pub(crate) fn node_command(node: &Path, working_dir: &Path) -> Command {
    let mut command = Command::new(node);
    command
        .current_dir(working_dir)
        .env("NODE_ENV", "production")
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .stdin(Stdio::null());

    #[cfg(windows)]
    command.creation_flags(windows_sys::Win32::System::Threading::CREATE_NO_WINDOW);

    command
}

fn spawn_logged(mut command: Command, log: &Path) -> Result<Child, String> {
    let stdout =
        File::create(log).map_err(|error| format!("Could not open {}: {error}", log.display()))?;
    let stderr = stdout
        .try_clone()
        .map_err(|error| format!("Could not open {} for error output: {error}", log.display()))?;
    command
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr))
        .spawn()
        .map_err(|error| format!("Could not start the process for {}: {error}", log.display()))
}

fn terminate(child: &mut Child) {
    if !matches!(child.try_wait(), Ok(Some(_))) {
        let _ = child.kill();
        let _ = child.wait();
    }
}

struct Secrets {
    session: String,
    credentials: String,
}

fn load_or_create_secrets(data_dir: &Path) -> Result<Secrets, String> {
    let path = data_dir.join("runtime-secrets");
    let contents = match fs::read_to_string(&path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            let mut bytes = [0_u8; 64];
            getrandom::fill(&mut bytes)
                .map_err(|error| format!("Could not generate a local secret: {error}"))?;
            let to_hex = |bytes: &[u8]| {
                bytes
                    .iter()
                    .map(|byte| format!("{byte:02x}"))
                    .collect::<String>()
            };
            let contents = format!("{}\n{}\n", to_hex(&bytes[..32]), to_hex(&bytes[32..]));
            match OpenOptions::new().write(true).create_new(true).open(&path) {
                Ok(mut file) => {
                    if let Err(error) = file
                        .write_all(contents.as_bytes())
                        .and_then(|()| file.sync_all())
                    {
                        drop(file);
                        let _ = fs::remove_file(&path);
                        return Err(format!("Could not write {}: {error}", path.display()));
                    }
                    contents
                }
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
                    fs::read_to_string(&path)
                        .map_err(|error| format!("Could not read {}: {error}", path.display()))?
                }
                Err(error) => return Err(format!("Could not create {}: {error}", path.display())),
            }
        }
        Err(error) => return Err(format!("Could not read {}: {error}", path.display())),
    };

    let valid = |line: &&str| line.len() == 64 && line.bytes().all(|byte| byte.is_ascii_hexdigit());
    let mut lines = contents.lines();
    match (
        lines.next().filter(valid),
        lines.next().filter(valid),
        lines.next(),
    ) {
        (Some(session), Some(credentials), None) if session != credentials => Ok(Secrets {
            session: session.to_owned(),
            credentials: credentials.to_owned(),
        }),
        _ => Err(format!(
            "The local secrets file {} is invalid.",
            path.display()
        )),
    }
}

fn loopback(port: u16) -> SocketAddr {
    SocketAddr::from((Ipv4Addr::LOCALHOST, port))
}

fn http_ok(port: u16, path: &str) -> bool {
    let result = (|| -> io::Result<bool> {
        let mut stream = TcpStream::connect_timeout(&loopback(port), PROBE_TIMEOUT)?;
        stream.set_read_timeout(Some(PROBE_TIMEOUT))?;
        stream.set_write_timeout(Some(PROBE_TIMEOUT))?;
        write!(
            stream,
            "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
        )?;

        let mut status = String::new();
        BufReader::new(stream).take(256).read_line(&mut status)?;
        let mut parts = status.split_ascii_whitespace();
        Ok(matches!(parts.next(), Some("HTTP/1.0" | "HTTP/1.1")) && parts.next() == Some("200"))
    })();
    result.unwrap_or(false)
}

#[cfg(windows)]
fn owns_listeners((api_id, web_id): (u32, u32)) -> Result<bool, String> {
    use std::{mem, slice};
    use windows_sys::Win32::{
        Foundation::{ERROR_INSUFFICIENT_BUFFER, NO_ERROR},
        NetworkManagement::IpHelper::{
            GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID,
            TCP_TABLE_OWNER_PID_LISTENER,
        },
        Networking::WinSock::AF_INET,
    };

    // The table contains DWORDs. A u32 buffer preserves their alignment and the
    // size returned by Windows bounds the flexible array of listener rows.
    let mut buffer = vec![0_u32; 1024];
    let offset = mem::offset_of!(MIB_TCPTABLE_OWNER_PID, table);
    for _ in 0..4 {
        let mut size = (buffer.len() * mem::size_of::<u32>()) as u32;
        let status = unsafe {
            GetExtendedTcpTable(
                buffer.as_mut_ptr().cast(),
                &mut size,
                0,
                u32::from(AF_INET),
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            )
        };
        match status {
            ERROR_INSUFFICIENT_BUFFER => {
                buffer.resize((size as usize).div_ceil(mem::size_of::<u32>()), 0);
            }
            NO_ERROR => {
                let count = buffer[0] as usize;
                let capacity = buffer.len() * mem::size_of::<u32>();
                let size = (size as usize).min(capacity);
                if size < offset || count > (size - offset) / mem::size_of::<MIB_TCPROW_OWNER_PID>()
                {
                    return Err("Windows returned an invalid TCP listener table.".into());
                }
                let rows = unsafe {
                    let first = buffer
                        .as_ptr()
                        .cast::<u8>()
                        .add(offset)
                        .cast::<MIB_TCPROW_OWNER_PID>();
                    slice::from_raw_parts(first, count)
                };
                let owns = |port, pid| {
                    rows.iter().any(|row| {
                        row.dwLocalAddr.to_ne_bytes() == Ipv4Addr::LOCALHOST.octets()
                            && u16::from_be(row.dwLocalPort as u16) == port
                            && row.dwOwningPid == pid
                    })
                };
                return Ok(owns(API_PORT, api_id) && owns(WEB_PORT, web_id));
            }
            _ => {
                return Err(format!(
                    "Could not identify the local service listeners (Windows error {status})."
                ))
            }
        }
    }
    Err("Could not read the Windows TCP listener table.".into())
}

#[cfg(not(windows))]
fn owns_listeners(_: (u32, u32)) -> Result<bool, String> {
    Err("The bundled AgentVerse runtime requires Windows.".into())
}
