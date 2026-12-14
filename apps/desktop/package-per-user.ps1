[CmdletBinding()]
param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'src-tauri/target/release/bundle/per-user')
)

$ErrorActionPreference = 'Stop'
$tauriRoot = Join-Path $PSScriptRoot 'src-tauri'
$config = Get-Content -LiteralPath (Join-Path $tauriRoot 'tauri.conf.json') -Raw | ConvertFrom-Json
$exe = Get-Item -LiteralPath (Join-Path $tauriRoot 'target/release/datalab-desktop.exe')
$archive = Get-Item -LiteralPath (Join-Path $tauriRoot 'runtime.tar.gz')
$idFile = Get-Item -LiteralPath (Join-Path $tauriRoot 'runtime-id.txt')
$icon = Get-Item -LiteralPath (Join-Path $tauriRoot 'icons/icon.ico')
$template = Join-Path $PSScriptRoot 'installer/per-user.wxs'
$wix = Join-Path $tauriRoot 'target/.tauri/WixTools-3.14.1'
$candle = Join-Path $wix 'candle.exe'
$light = Join-Path $wix 'light.exe'
if (!(Test-Path -LiteralPath $candle) -or !(Test-Path -LiteralPath $light)) {
    throw 'Build the standard Tauri MSI first to prepare the release binaries and local WiX tools.'
}
if ($exe.VersionInfo.ProductName -ne $config.productName -or $exe.VersionInfo.ProductVersion -ne $config.version) {
    throw "Build the $($config.productName) $($config.version) release before packaging."
}
$runtimeId = (Get-Content -LiteralPath $idFile.FullName -Raw).Trim()
if ((Get-FileHash -LiteralPath $archive.FullName -Algorithm SHA256).Hash -ne $runtimeId) {
    throw 'The runtime archive does not match its runtime-id.txt.'
}
$marker = & (Join-Path $env:SystemRoot 'System32/tar.exe') -xOf $archive.FullName './.datafoundry-runtime'
if ($LASTEXITCODE -ne 0 -or $marker -ne "$($config.productName) $($config.version)") {
    throw 'The runtime archive is from another release. Rebuild using the Tauri beforeBuildCommand.'
}

$output = New-Item -ItemType Directory -Path $OutputDirectory -Force
$object = Join-Path $output.FullName 'per-user.wixobj'
$msi = Join-Path $output.FullName "$($config.productName)_$($config.version)_x64_per-user.msi"
if (Test-Path -LiteralPath $msi) { throw "MSI already exists. Choose a different -OutputDirectory. $msi" }

& $candle -nologo -arch x64 -out $object `
    "-dProductName=$($config.productName)" "-dProductVersion=$($config.version)" `
    "-dPublisher=$($config.bundle.publisher)" "-dHomepage=$($config.bundle.homepage)" `
    "-dAppIcon=$($icon.FullName)" "-dAppExe=$($exe.FullName)" `
    "-dRuntimeTar=$($archive.FullName)" "-dRuntimeId=$($idFile.FullName)" $template
if ($LASTEXITCODE -ne 0) { throw "WiX candle failed with exit code $LASTEXITCODE." }
& $light -nologo -out $msi $object
if ($LASTEXITCODE -ne 0) { throw "WiX light failed with exit code $LASTEXITCODE." }
& (Join-Path $PSScriptRoot 'verify-per-user.ps1') -Installer $msi
