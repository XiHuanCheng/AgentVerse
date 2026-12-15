#Requires -Version 7
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $Scratch,
    [string] $ArchiveDirectory = (Join-Path $PSScriptRoot 'src-tauri')
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This is an interactive Windows desktop check.' }
if ([version]((node --version).TrimStart('v')) -lt [version]'22.13.0') { throw 'Use Node.js 22.13 or newer.' }
$archive = (Resolve-Path (Join-Path $ArchiveDirectory 'runtime.tar.gz')).Path
$id = (Get-Content -Raw (Join-Path $ArchiveDirectory 'runtime-id.txt')).Trim()
if ((Get-FileHash -LiteralPath $archive).Hash -ne $id) { throw 'Desktop runtime hash mismatch.' }
$root = (New-Item -Type Directory -Force -Path $Scratch).FullName
$tag = [guid]::NewGuid().ToString('N')
$run = (New-Item -Type Directory -Path "$root/run-$tag").FullName
$tauri = (New-Item -Type Directory -Path "$run/src-tauri").FullName
Copy-Item -LiteralPath "$PSScriptRoot/launcher" -Destination $run -Recurse
foreach ($name in 'src','icons','Cargo.toml','Cargo.lock','build.rs','tauri.conf.json') {
    Copy-Item -LiteralPath "$PSScriptRoot/src-tauri/$name" -Destination $tauri -Recurse
}

# Tauri's single-instance plugin keys its mutex on the app identifier. Keep the
# installed app running and isolate data, WebView profile, identity and listeners.
function Set-TestSource([string]$Path, [string]$Before, [string]$After) {
    $text = Get-Content -Raw -LiteralPath $Path
    if (-not $text.Contains($Before)) { throw "Expected desktop startup code missing from $Path" }
    Set-Content -LiteralPath $Path -Value $text.Replace($Before, $After) -Encoding utf8
}
$config = Get-Content -Raw "$tauri/tauri.conf.json" | ConvertFrom-Json
$config.identifier = "io.github.datagallery-lab.agentverse-tray-qa-$tag"
$config.app.windows[0].title = "AgentVerse Tray QA $tag"
$config | ConvertTo-Json -Depth 32 | Set-Content "$tauri/tauri.conf.json" -Encoding utf8
Set-TestSource "$tauri/src/main.rs" 'app.path().app_local_data_dir()?' 'std::path::PathBuf::from(std::env::var_os("DATAFOUNDRY_TRAY_TEST_DIR").expect("isolated data"))'
Set-TestSource "$tauri/src/runtime.rs" 'WEB_PORT: u16 = 48786' 'WEB_PORT: u16 = 49786'
Set-TestSource "$tauri/src/runtime.rs" 'API_PORT: u16 = 48787' 'API_PORT: u16 = 49787'

$env:TEMP = $run
$env:TMP = $run
$env:CARGO_PROFILE_DEV_DEBUG = '0'
$env:CARGO_INCREMENTAL = '0'
if (-not $env:CARGO_HOME) { $env:CARGO_HOME = Join-Path $root 'cargo' }
$target = Join-Path $root 'target'
Push-Location $tauri
try {
    cargo build --locked --target-dir $target -j 1
    if ($LASTEXITCODE) { throw 'Desktop compilation failed.' }
} finally {
    Pop-Location
}

# Only a freshly built executable with the test identity can enter the QA harness.
$exe = Join-Path $run 'agentverse-tray-qa.exe'
Copy-Item -LiteralPath "$target/debug/datalab-desktop.exe" -Destination $exe
Copy-Item -Path "$target/debug/*.dll" -Destination $run
Copy-Item -LiteralPath $archive -Destination "$run/runtime.tar.gz"
Set-Content "$run/runtime-id.txt" -Value $id -Encoding utf8
node "$PSScriptRoot/tray-probe.mjs" $run
if ($LASTEXITCODE) { throw "Tray verification failed. See $run/data/logs" }
