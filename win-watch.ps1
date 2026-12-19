param(
    [int]$IntervalMs = 4000,
    [int]$Once = 0
)

# Read-only Windows watcher for DeepSeek focus. It prints one compact JSON scan
# per line and makes no changes to the machine. Every OS string produced by
# this file is ASCII; user-facing Chinese text lives in the Host JavaScript.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$dshPid = 0
try { $dshPid = [int]$env:DEEPSEEK_FOCUS_HOST_PID } catch { }
$dshExe = [string]$env:DEEPSEEK_FOCUS_HOST_EXE
$awakeMode = ''
try { $awakeMode = [string]$env:DEEPSEEK_FOCUS_AWAKE_MODE } catch { }
$script:AsTaskGeneric = $null
$script:MediaTypesReady = $false
$script:AwakeReady = $false
$script:AwakeSetupError = ''

# Optional full-power keep-awake: the watcher's own thread holds
# ES_SYSTEM_REQUIRED while the setting is "ac" (only on AC) or "always".
# Exiting this process drops the request automatically.
if ($awakeMode -eq 'ac' -or $awakeMode -eq 'always') {
    try {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DeepSeekFocusAwake {
    [StructLayout(LayoutKind.Sequential)] struct POWER_STATUS { public byte ACLineStatus; public byte BatteryFlag; public byte BatteryLifePercent; public byte SystemStatusFlag; public int BatteryLifeTime; public int BatteryFullLifeTime; }
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out POWER_STATUS status);
    public static int IsAcOnline() { POWER_STATUS status; if (!GetSystemPowerStatus(out status)) { return -1; } return status.ACLineStatus; }
    public static uint Hold(bool on) { return SetThreadExecutionState(on ? (0x80000000u | 0x00000001u) : 0x80000000u); }
}
'@ -ErrorAction Stop
        $script:AwakeReady = $true
    } catch {
        $awakeMode = ''
        $script:AwakeSetupError = $_.Exception.Message
    }
}

function Initialize-MediaTypes {
    if ($script:MediaTypesReady) { return }
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
    $script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    if ($null -eq $script:AsTaskGeneric) { throw 'WindowsRuntime AsTask helper was not found' }
    $script:MediaTypesReady = $true
}

function Get-VisibleProcesses {
    $result = New-Object System.Collections.ArrayList
    $errors = New-Object System.Collections.ArrayList

    $parentOf = @{}
    $childrenOf = @{}
    try {
        $cim = @(Get-CimInstance Win32_Process -Filter 'ProcessId > 0' -Property ProcessId, ParentProcessId -ErrorAction Stop)
        foreach ($row in $cim) {
            $procId = [int]$row.ProcessId
            $parentId = [int]$row.ParentProcessId
            $parentOf[$procId] = $parentId
            if (-not $childrenOf.ContainsKey($parentId)) {
                $childrenOf[$parentId] = New-Object System.Collections.ArrayList
            }
            [void]$childrenOf[$parentId].Add($procId)
        }
    } catch {
        [void]$errors.Add('process: ' + $_.Exception.Message)
    }

    $protected = New-Object 'System.Collections.Generic.HashSet[int]'
    $seeds = New-Object 'System.Collections.Generic.Queue[int]'

    # Protect the host process, everything named "DeepSeek Harness", and its
    # descendants (renderer/GPU helpers, tool processes, terminal tests).
    # Also trust the host executable path only when it is specific; a generic
    # runner such as node.exe or python.exe would otherwise protect every app
    # started with the same runtime.
    if ($dshPid -gt 0) { $seeds.Enqueue($dshPid) }
    $exeLeaf = ''
    try { $exeLeaf = [System.IO.Path]::GetFileName($dshExe).ToLowerInvariant() } catch { }
    $genericHosts = @('node.exe', 'nodejs.exe', 'bun.exe', 'deno.exe', 'python.exe', 'pythonw.exe', 'electron.exe')
    $trustExePath = ($dshExe -ne '' -and $genericHosts -notcontains $exeLeaf)
    try {
        foreach ($proc in @(Get-Process -ErrorAction SilentlyContinue)) {
            try {
                if ($proc.ProcessName -ieq 'DeepSeek Harness') {
                    $seeds.Enqueue([int]$proc.Id)
                } elseif ($trustExePath -and $proc.Path -ieq $dshExe) {
                    $seeds.Enqueue([int]$proc.Id)
                }
            } catch { }
        }
    } catch {
        [void]$errors.Add('process: ' + $_.Exception.Message)
    }

    $expanded = New-Object 'System.Collections.Generic.HashSet[int]'
    while ($seeds.Count -gt 0) {
        $id = $seeds.Dequeue()
        if (-not $expanded.Add($id)) { continue }
        [void]$protected.Add($id)
        if ($childrenOf.ContainsKey($id)) {
            foreach ($childId in $childrenOf[$id]) { $seeds.Enqueue([int]$childId) }
        }
    }

    # Walk the host's ancestor chain so a terminal (or explorer) that launched
    # DeepSeek is not a target. Protect ancestors individually; never expand
    # downward from them, or every explorer child would be treated as DeepSeek.
    $cursor = $dshPid
    $guard = 0
    $seenAncestors = New-Object 'System.Collections.Generic.HashSet[int]'
    while ($cursor -gt 0 -and $parentOf.ContainsKey($cursor) -and $guard -lt 64) {
        $ancestor = [int]$parentOf[$cursor]
        [void]$protected.Add($cursor)
        if ($ancestor -le 0 -or $ancestor -eq $cursor) { break }
        if (-not $seenAncestors.Add($ancestor)) { break }
        $cursor = $ancestor
        $guard += 1
    }

    try {
        foreach ($proc in @(Get-Process -ErrorAction SilentlyContinue)) {
            $handle = [long]0
            try { $handle = $proc.MainWindowHandle.ToInt64() } catch { }
            if ($handle -eq 0) { continue }
            $procId = [int]$proc.Id
            try { $path = [string]$proc.Path } catch { $path = '' }
            $title = ''
            try { $title = [string]$proc.MainWindowTitle } catch { }
            $parentId = 0
            if ($parentOf.ContainsKey($procId)) { $parentId = [int]$parentOf[$procId] }
            $startMs = [int64]0
            try { $startMs = [int64]([DateTimeOffset]$proc.StartTime).ToUnixTimeMilliseconds() } catch { }
            [void]$result.Add([ordered]@{
                pid = $procId
                name = [string]$proc.ProcessName
                path = $path
                windowTitle = $title
                hasWindow = $true
                parentPid = $parentId
                start = $startMs
                protected = $protected.Contains($procId)
            })
        }
    } catch {
        [void]$errors.Add('process: ' + $_.Exception.Message)
    }

    return @{ Processes = $result; Errors = $errors }
}

function Get-MediaSessions {
    $result = New-Object System.Collections.ArrayList
    $errors = New-Object System.Collections.ArrayList
    try {
        Initialize-MediaTypes
        $operation = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()
        $task = $script:AsTaskGeneric.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]).Invoke($null, @($operation))
        if (-not $task.Wait(3000)) { throw 'media session manager timed out' }
        $manager = $task.Result
        $sessions = @($manager.GetSessions())
        foreach ($session in $sessions) {
            $appId = ''
            $status = 'unknown'
            $title = ''
            $artist = ''
            try { $appId = [string]$session.SourceAppUserModelId } catch { }
            try {
                $playback = $session.GetPlaybackInfo()
                if ($null -eq $playback -or [string]::IsNullOrWhiteSpace([string]$playback.PlaybackStatus)) {
                    throw 'playback status unavailable'
                }
                $status = [string]$playback.PlaybackStatus
            } catch {
                # A partial media read must not make an unread session look
                # idle: classifyScan treats any "media:" error as unknown and
                # skips closing media apps instead.
                $status = 'unknown'
                [void]$errors.Add('media: playback status: ' + $_.Exception.Message)
            }
            try {
                $propsOp = $session.TryGetMediaPropertiesAsync()
                if ($null -ne $propsOp) {
                    $propsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
                    $propsTask = $script:AsTaskGeneric.MakeGenericMethod($propsType).Invoke($null, @($propsOp))
                    if ($propsTask.Wait(700)) {
                        $props = $propsTask.Result
                        $title = [string]$props.Title
                        $artist = [string]$props.Artist
                    }
                }
            } catch { }
            [void]$result.Add([ordered]@{
                appId = $appId
                status = $status
                title = $title
                artist = $artist
            })
        }
    } catch {
        [void]$errors.Add('media: ' + $_.Exception.Message)
    }
    return @{ Media = $result; Errors = $errors }
}

while ($true) {
    $started = [System.Diagnostics.Stopwatch]::StartNew()
    $errors = New-Object System.Collections.ArrayList
    $processes = New-Object System.Collections.ArrayList
    $media = New-Object System.Collections.ArrayList
    $acOnline = $null
    $awakeNow = $false

    if ($script:AwakeReady) {
        try {
            $acRaw = [DeepSeekFocusAwake]::IsAcOnline()
            if ($acRaw -ge 0) { $acOnline = ($acRaw -eq 1) }
            $wantAwake = ($awakeMode -eq 'always') -or ($acOnline -eq $true)
            $holdResult = [DeepSeekFocusAwake]::Hold($wantAwake)
            $awakeNow = $wantAwake -and ($holdResult -ne 0)
            if ($wantAwake -and -not $awakeNow) { [void]$errors.Add('awake: SetThreadExecutionState failed') }
        } catch {
            $awakeNow = $false
            [void]$errors.Add('awake: ' + $_.Exception.Message)
        }
    }
    if ($script:AwakeSetupError -ne '') {
        [void]$errors.Add('awake: ' + $script:AwakeSetupError)
    }

    try {
        $readProcesses = Get-VisibleProcesses
        $processes = $readProcesses.Processes
        foreach ($message in $readProcesses.Errors) { [void]$errors.Add([string]$message) }
    } catch {
        [void]$errors.Add('process: ' + $_.Exception.Message)
    }
    try {
        $readMedia = Get-MediaSessions
        $media = $readMedia.Media
        foreach ($message in $readMedia.Errors) { [void]$errors.Add([string]$message) }
    } catch {
        [void]$errors.Add('media: ' + $_.Exception.Message)
    }

    $payload = [ordered]@{
        ok = $true
        at = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
        durationMs = [int]$started.ElapsedMilliseconds
        processes = @($processes)
        media = @($media)
        errors = @($errors)
        ac = $acOnline
        awake = $awakeNow
    }
    $json = $payload | ConvertTo-Json -Depth 6 -Compress
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()

    if ($Once -eq 1) { break }
    $elapsed = [int]$started.ElapsedMilliseconds
    $wait = $IntervalMs - $elapsed
    if ($wait -lt 300) { $wait = 300 }
    Start-Sleep -Milliseconds $wait

    if ($dshPid -gt 0) {
        $hostProcess = Get-Process -Id $dshPid -ErrorAction SilentlyContinue
        if ($null -eq $hostProcess) { break }
    }
}
