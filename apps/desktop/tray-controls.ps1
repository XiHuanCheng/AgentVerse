#Requires -Version 7
param(
    [Parameter(Mandatory)] [ValidateSet('Status','Close','Open','MenuOpen','Quit')] [string]$Action,
    [Parameter(Mandatory)] [int]$DesktopId,
    [Parameter(Mandatory)] [string]$RunPath
)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $RunPath 'agentverse-tray-qa.exe'
if ((Get-Process -Id $DesktopId).Path -ne $exe) { throw 'Not the isolated test executable.' }

# Scope all native window events to this test process. Never send global keys,
# move the cursor or operate on the installed app's windows.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class TrayProbe {
    delegate bool EnumProc(IntPtr h, IntPtr unused);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc callback, IntPtr unused);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int max);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool PostMessage(IntPtr h, uint msg, int w, int l);
    [DllImport("user32")] static extern IntPtr SendMessage(IntPtr h, uint msg, int w, int l);
    [DllImport("user32")] static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32")] static extern uint GetMenuItemID(IntPtr menu, int position);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetMenuString(IntPtr menu, int pos, StringBuilder s, int max, uint flags);
    public static IntPtr Find(int pid, string cls, string caption) {
        IntPtr result = IntPtr.Zero;
        EnumWindows((h, unused) => {
            uint owner;
            GetWindowThreadProcessId(h, out owner);
            if (owner != pid) return true;
            var name = new StringBuilder(512);
            GetClassName(h, name, name.Capacity);
            var title = new StringBuilder(512);
            GetWindowText(h, title, title.Capacity);
            if (cls != "" && name.ToString() != cls) return true;
            if (caption != "" && title.ToString() != caption) return true;
            result = h;
            return false;
        }, IntPtr.Zero);
        return result;
    }
    public static void Post(int pid, IntPtr h, uint msg, int w, int l) {
        uint owner;
        GetWindowThreadProcessId(h, out owner);
        if (pid != owner || !PostMessage(h, msg, w, l)) throw new Exception("Test window unavailable");
    }
    public static int MenuCommand(IntPtr popup, string label) {
        var menu = SendMessage(popup, 0x1e1, 0, 0); // MN_GETHMENU
        for (int index = 0; index < GetMenuItemCount(menu); index++) {
            var item = new StringBuilder(128);
            GetMenuString(menu, index, item, item.Capacity, 0x400); // MF_BYPOSITION
            if (item.ToString().Replace("&","") == label) return (int)GetMenuItemID(menu, index);
        }
        throw new Exception("The native tray menu is missing " + label);
    }
}
'@
$tag = (Split-Path $RunPath -Leaf).Substring(4)
$window = [TrayProbe]::Find($DesktopId, '', "AgentVerse Tray QA $tag")
$tray = [TrayProbe]::Find($DesktopId, 'tray_icon_app', '')
if ($window -eq [IntPtr]::Zero -or $tray -eq [IntPtr]::Zero) { throw "Missing test window or tray ($window / $tray)" }
switch ($Action) {
    'Close' {
        # SC_CLOSE routes through the same CloseRequested handler as Alt+F4.
        [TrayProbe]::Post($DesktopId, $window, 0x112, 0xf060, 0)
    }
    'Open' {
        # tray-icon 0.27.0 registers 6002 as its Shell_NotifyIcon callback.
        [TrayProbe]::Post($DesktopId, $tray, 6002, 0, 0x202)
    }
    { $_ -in 'MenuOpen','Quit' } {
        [TrayProbe]::Post($DesktopId, $tray, 6002, 0, 0x205)
        for ($i = 0; $i -lt 100; $i++) {
            $popup = [TrayProbe]::Find($DesktopId, '#32768', '')
            if ($popup -ne [IntPtr]::Zero) { break }
            Start-Sleep -Milliseconds 30
        }
        if ($popup -eq [IntPtr]::Zero) { throw 'No native tray popup appeared.' }
        $label = if ($Action -eq 'Quit') { '退出 AgentVerse' } else { '打开 AgentVerse' }
        $command = [TrayProbe]::MenuCommand($popup, $label)
        [TrayProbe]::Post($DesktopId, $tray, 0x1f, 0, 0) # WM_CANCELMODE ends TrackPopupMenu
        [TrayProbe]::Post($DesktopId, $tray, 0x111, $command, 0) # WM_COMMAND
        if ($Action -eq 'Quit') { return }
    }
}
if ($Action -ne 'Status') {
    for ($i = 0; $i -lt 100; $i++) {
        if ([TrayProbe]::IsWindowVisible($window) -eq ($Action -in 'Open','MenuOpen')) { break }
        Start-Sleep -Milliseconds 30
    }
}
$children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$DesktopId AND Name='node.exe'" |
    Sort-Object ProcessId | Select-Object -ExpandProperty ProcessId)
@{ visible = [TrayProbe]::IsWindowVisible($window); window = $window.ToInt64(); children = $children } | ConvertTo-Json -Compress
