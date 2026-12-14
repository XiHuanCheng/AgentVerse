[CmdletBinding()]
param([Parameter(Mandatory)][string]$Installer)

# Read the Windows Installer tables without launching the installer.
$ErrorActionPreference = 'Stop'
$msi = Get-Item -LiteralPath $Installer
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
$upgradeCode = '{4D873DFA-F1E5-43F7-A3A9-4139739E6915}'
$windowsInstaller = New-Object -ComObject WindowsInstaller.Installer
$database = $windowsInstaller.OpenDatabase($msi.FullName, 0)
$properties = @{}
$view = $database.OpenView('SELECT * FROM Property')
$view.Execute()
while ($record = $view.Fetch()) { $properties[$record.StringData(1)] = $record.StringData(2) }
$view.Close()
$summary = $database.SummaryInformation(0)
if ($properties.ProductName -ne $config.productName -or $properties.ProductVersion -ne $config.version) {
    throw 'The MSI product name or version does not match Tauri.'
}
if ($properties.ALLUSERS -or !(8 -band $summary.Property(15)) -or $summary.Property(7) -notmatch '^x64;') {
    throw 'Expected an x64 per-user MSI.'
}
if ($properties.UpgradeCode -ne $upgradeCode -or $properties.SecureCustomProperties -notmatch '\bWIX_UPGRADE_DETECTED\b') {
    throw 'The installer must preserve the DataLab per-user upgrade family.'
}
$detectsPrevious = $false
$view = $database.OpenView('SELECT `UpgradeCode`, `VersionMin`, `VersionMax`, `ActionProperty` FROM `Upgrade`')
$view.Execute()
while ($record = $view.Fetch()) {
    if ($record.StringData(1) -eq $upgradeCode -and !$record.StringData(2) -and
        $record.StringData(3) -eq $config.version -and $record.StringData(4) -eq 'WIX_UPGRADE_DETECTED') {
        $detectsPrevious = $true
    }
}
$view.Close()
if (!$detectsPrevious) { throw 'The MSI must detect earlier per-user releases.' }

$files = @{}
$view = $database.OpenView('SELECT `FileName`, `FileSize` FROM `File`')
$view.Execute()
while ($record = $view.Fetch()) {
    $name = ($record.StringData(1) -split '\|')[-1]
    $files[$name] = $record.IntegerData(2)
}
$view.Close()
if ($files.Count -ne 3 -or $files['datalab-desktop.exe'] -lt 1 -or
    $files['runtime.tar.gz'] -lt 1 -or $files['runtime-id.txt'] -ne 65) {
    throw 'The MSI must contain only the desktop executable, runtime archive and its SHA-256 ID.'
}

[pscustomobject]@{
    Installer = $msi.FullName
    ProductVersion = $properties.ProductVersion
    ProductCode = $properties.ProductCode
    UpgradeCode = $properties.UpgradeCode
    Bytes = $msi.Length
}
