param(
    [string]$Action = ''
)

# DeepSeek focus - full-power ("full effort") helper.
#
# Every mutation this script makes is recorded in a state file BEFORE it is
# applied, and is undone by -Action restore (also called at the next startup
# when a state file is left behind). No service, task, startup entry or
# permanent policy is installed.
#
# Actions (all print one compact JSON object on stdout and exit 0):
#   apply      start a new boost session for the given level
#   reconcile  add DeepSeek child/visible processes that appeared later
#   restore    undo everything recorded in the state file
#   probe      read-only: AC state, effective power mode, energy-saver flag
#
# Payload is base64(UTF-8 JSON) in DEEPSEEK_FOCUS_BOOST_PAYLOAD:
#   { action, level, hostPid, hostExe, statePath, windowsRoot, protectedNames }
#
# Level ladder: 1 = DSH tree AboveNormal + EcoQoS off; 2 += keep awake (AC);
# 3 += AC power mode "best performance"; 4 += DSH tree High + other visible
# apps BelowNormal.
#
# Every OS string produced by this file is ASCII; user-facing Chinese text
# lives in the Host JavaScript.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

function Write-JsonLine {
    param($Value)
    [Console]::Out.WriteLine(($Value | ConvertTo-Json -Depth 12 -Compress))
    [Console]::Out.Flush()
}

function Get-NowMs {
    return [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
}

function Get-EnergySaverState {
    try {
        $value = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Power' -Name 'EnergySaverState' -ErrorAction Stop).EnergySaverState
        return [int]$value
    } catch {
        return $null
    }
}

function Convert-EffectivePowerName {
    param([string]$Guid)
    switch ($Guid.ToLowerInvariant()) {
        '961cc777-2547-4f9d-8174-7d86181b8a7a' { return 'best-efficiency' }
        'ded574b5-45a0-4f42-8737-46345c09c238' { return 'best-performance' }
        '00000000-0000-0000-0000-000000000000' { return 'balanced' }
        default { return 'other' }
    }
}

function Read-StateFile {
    try {
        if (-not (Test-Path -LiteralPath $script:StatePath)) { return $null }
        $text = [System.IO.File]::ReadAllText($script:StatePath, [System.Text.Encoding]::UTF8)
        if ([string]::IsNullOrWhiteSpace($text)) { return $null }
        return ($text | ConvertFrom-Json)
    } catch {
        try {
            $backup = $script:StatePath + '.bak'
            if (Test-Path -LiteralPath $backup) {
                $text = [System.IO.File]::ReadAllText($backup, [System.Text.Encoding]::UTF8)
                if (-not [string]::IsNullOrWhiteSpace($text)) { return ($text | ConvertFrom-Json) }
            }
        } catch { }
        return $null
    }
}

function Write-StateFile {
    param($State)
    try {
        $directory = Split-Path -Parent $script:StatePath
        if ($directory -and -not (Test-Path -LiteralPath $directory)) {
            [void][System.IO.Directory]::CreateDirectory($directory)
        }
        $json = $State | ConvertTo-Json -Depth 12
        $temp = $script:StatePath + '.tmp'
        [System.IO.File]::WriteAllText($temp, $json, [System.Text.UTF8Encoding]::new($false))
        if (Test-Path -LiteralPath $script:StatePath) {
            $backup = $script:StatePath + '.bak'
            try { [System.IO.File]::Copy($script:StatePath, $backup, $true) } catch { }
            try {
                [System.IO.File]::Replace($temp, $script:StatePath, $null)
            } catch {
                [System.IO.File]::Copy($temp, $script:StatePath, $true)
                Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue
            }
        } else {
            Move-Item -LiteralPath $temp -Destination $script:StatePath -Force
        }
    } catch {
        # A state write failure is reported by the caller through $errors.
        throw
    }
}

function Get-PriorityRank {
    param([int]$Class)
    switch ($Class) {
        64 { return 0 }       # Idle
        16384 { return 1 }    # BelowNormal
        32 { return 2 }       # Normal
        32768 { return 3 }    # AboveNormal
        128 { return 4 }      # High
        256 { return 5 }      # Realtime
        default { return -1 }
    }
}

function Get-DesiredPriorityClass {
    param([int]$Level)
    if ($Level -ge 4) { return 128 }        # High
    if ($Level -ge 1) { return 32768 }      # AboveNormal
    return 0
}

function Get-RowStartMs {
    param($Row)
    try {
        if ($null -ne $Row.CreationDate) {
            return [int64]([DateTimeOffset]$Row.CreationDate).ToUnixTimeMilliseconds()
        }
    } catch { }
    return [int64]0
}

function Get-ProcessStartMs {
    param($Process)
    try {
        return [int64]([DateTimeOffset]$Process.StartTime).ToUnixTimeMilliseconds()
    } catch {
        return [int64]0
    }
}

function Test-ProcessIdentity {
    param($Entry)
    if ($null -eq $Entry) { return $false }
    $procId = [int]$Entry.pid
    try { $process = Get-Process -Id $procId -ErrorAction Stop } catch { return $false }
    $stored = [int64]0
    if ($Entry.PSObject.Properties['start'] -and $null -ne $Entry.start) { $stored = [int64]$Entry.start }
    if ($stored -le 0) { return $true }
    $actual = Get-ProcessStartMs $process
    if ($actual -le 0) { return $false }
    return ([Math]::Abs($actual - $stored) -lt 2000)
}

function Get-DshTree {
    param([int]$HostPid, [string]$HostExe, $Rows)

    $byPid = @{}
    $children = @{}
    foreach ($row in $Rows) {
        $procId = [int]$row.ProcessId
        $parentId = [int]$row.ParentProcessId
        $byPid[$procId] = $row
        if (-not $children.ContainsKey($parentId)) {
            $children[$parentId] = New-Object System.Collections.ArrayList
        }
        [void]$children[$parentId].Add($procId)
    }

    $dsh = @{}
    $hostLeaf = ''
    try { $hostLeaf = [System.IO.Path]::GetFileName($HostExe).ToLowerInvariant() } catch { }
    $genericHosts = @('node.exe', 'nodejs.exe', 'bun.exe', 'deno.exe', 'python.exe', 'pythonw.exe', 'electron.exe')
    $trustExePath = ($HostExe -ne '' -and $genericHosts -notcontains $hostLeaf)
    foreach ($row in $Rows) {
        $name = ''
        $exe = ''
        if ($null -ne $row.Name) { $name = [string]$row.Name }
        if ($null -ne $row.ExecutablePath) { $exe = [string]$row.ExecutablePath }
        if ($name -ieq 'DeepSeek Harness.exe' -or ($trustExePath -and $exe -ieq $HostExe)) {
            $dsh[[int]$row.ProcessId] = $true
        }
    }

    $root = 0
    if ($dsh.ContainsKey($HostPid)) {
        $root = $HostPid
        for ($i = 0; $i -lt 32; $i++) {
            $row = $byPid[$root]
            if ($null -eq $row) { break }
            $parent = [int]$row.ParentProcessId
            if ($parent -gt 0 -and $dsh.ContainsKey($parent)) { $root = $parent } else { break }
        }
    } elseif ($HostPid -gt 0 -and $byPid.ContainsKey($HostPid)) {
        # A generic runtime (node.exe, electron.exe, ...) can host unrelated
        # apps. Start at the supplied host PID instead of treating every
        # same-executable process as DeepSeek.
        $root = $HostPid
    } else {
        # Fallback: first DeepSeek process whose parent is not a DeepSeek process.
        foreach ($candidate in $dsh.Keys) {
            $row = $byPid[$candidate]
            if ($null -eq $row) { continue }
            $parent = [int]$row.ParentProcessId
            if (-not $dsh.ContainsKey($parent)) { $root = [int]$candidate; break }
        }
    }
    if ($root -eq 0) { return @() }

    $result = New-Object System.Collections.ArrayList
    $seen = New-Object 'System.Collections.Generic.HashSet[int]'
    $queue = New-Object 'System.Collections.Generic.Queue[int]'
    $queue.Enqueue([int]$root)
    while ($queue.Count -gt 0) {
        $procId = $queue.Dequeue()
        if (-not $seen.Add($procId)) { continue }
        if ($byPid.ContainsKey($procId)) { [void]$result.Add($byPid[$procId]) }
        if ($children.ContainsKey($procId)) {
            foreach ($child in $children[$procId]) { $queue.Enqueue([int]$child) }
        }
    }
    return @($result)
}

function Get-OtherVisibleCandidates {
    param($TreeIds, $ProtectedNames, [string]$WindowsRoot)

    $output = New-Object System.Collections.ArrayList
    $rootPrefix = ''
    if ($WindowsRoot) { $rootPrefix = ([string]$WindowsRoot).TrimEnd('\').ToLowerInvariant() + '\' }

    foreach ($process in @(Get-Process -ErrorAction SilentlyContinue)) {
        $procId = [int]$process.Id
        try {
            if ($process.MainWindowHandle -eq 0) { continue }
        } catch { continue }
        if ($TreeIds.Contains($procId)) { continue }
        $procName = ''
        try { $procName = [string]$process.ProcessName } catch { }
        if ($procName -eq '') { continue }
        if ($ProtectedNames.Contains($procName.ToLowerInvariant())) { continue }
        # Extreme mode may demote "other" apps, but the user's keep list is a
        # safety boundary: browsers, editors, terminals, chat and other kept
        # work apps are not demoted either.
        $kept = $false
        foreach ($pattern in $script:KeepPatterns) {
            if ($procName -like [string]$pattern) { $kept = $true; break }
        }
        if ($kept) { continue }
        $path = ''
        try { $path = [string]$process.Path } catch { }
        if ($rootPrefix -ne '' -and $path -ne '' -and $path.ToLowerInvariant().StartsWith($rootPrefix)) { continue }
        $class = [DeepSeekBoostNative]::GetPriority($procId)
        if ($class -lt 0) { continue }
        if ((Get-PriorityRank $class) -le 1) { continue }   # already BelowNormal or Idle
        $start = Get-ProcessStartMs $process
        [void]$output.Add([pscustomobject][ordered]@{
            pid = $procId
            name = $procName
            start = $start
            before = [int]$class
        })
    }
    return @($output)
}

function Invoke-RestoreState {
    param($State)

    $now = Get-NowMs
    if ($null -eq $State) {
        return [ordered]@{ ok = $true; action = 'restore'; restored = $false; at = $now; errors = @() }
    }
    if ($State.PSObject.Properties['phase'] -and [string]$State.phase -eq 'restored') {
        return [ordered]@{ ok = $true; action = 'restore'; restored = $false; at = $now; errors = @() }
    }

    $errors = New-Object System.Collections.ArrayList
    $restored = 0

    $targets = @()
    if ($State.PSObject.Properties['targets'] -and $null -ne $State.targets) { $targets = @($State.targets) }
    foreach ($target in $targets) {
        if ($null -eq $target) { continue }
        if (-not (Test-ProcessIdentity $target)) { continue }
        $procId = [int]$target.pid
        $current = [DeepSeekBoostNative]::GetPriority($procId)
        if ($current -lt 0) { continue }
        $before = [int]$target.before
        $after = [int]$target.after
        if ($after -ne $before -and $current -eq $after) {
            $err = [DeepSeekBoostNative]::SetPriority($procId, [uint32]$before)
            if ($err -eq 0) { $restored += 1 } else { [void]$errors.Add("priority restore [$procId]: $err") }
        }
        if ([int]$target.ecoAfterControl -ge 0) {
            $ecoText = [DeepSeekBoostNative]::GetEco($procId)
            if ($ecoText.StartsWith('OK:')) {
                $parts = $ecoText.Split(':')
                $control = [int]$parts[1]
                $ecoState = [int]$parts[2]
                if ($control -eq [int]$target.ecoAfterControl -and $ecoState -eq [int]$target.ecoAfterState) {
                    $err = [DeepSeekBoostNative]::SetEco($procId, [uint32]$target.ecoBeforeControl, [uint32]$target.ecoBeforeState)
                    if ($err -eq 0) { $restored += 1 } else { [void]$errors.Add("eco restore [$procId]: $err") }
                }
            }
        }
    }

    $others = @()
    if ($State.PSObject.Properties['others'] -and $null -ne $State.others) { $others = @($State.others) }
    foreach ($other in $others) {
        if ($null -eq $other) { continue }
        if (-not (Test-ProcessIdentity $other)) { continue }
        $procId = [int]$other.pid
        $current = [DeepSeekBoostNative]::GetPriority($procId)
        if ($current -lt 0) { continue }
        $before = [int]$other.before
        $after = [int]$other.after
        if ($after -ne $before -and $current -eq $after) {
            $err = [DeepSeekBoostNative]::SetPriority($procId, [uint32]$before)
            if ($err -eq 0) { $restored += 1 } else { [void]$errors.Add("demote restore [$procId]: $err") }
        }
    }

    if ($State.PSObject.Properties['power'] -and $null -ne $State.power) {
        $power = $State.power
        if ($power.changed -eq $true) {
            try {
                [void][guid]::Parse([string]$power.before)
                $currentAc = [DeepSeekBoostNative]::GetConfiguredAc()
                if ($currentAc -ieq [string]$power.after) {
                    $rc = [DeepSeekBoostNative]::SetConfiguredAc([string]$power.before)
                    if ($rc -ne 0) { [void]$errors.Add("power restore rc=$rc") }
                }
            } catch {
                [void]$errors.Add('power restore: ' + $_.Exception.Message)
            }
        }
    }

    # If any item could not be restored, keep the state retryable instead of
    # claiming success. A later restore/apply will try the remaining items.
    $State.phase = $(if ($errors.Count -eq 0) { 'restored' } else { 'active' })
    $State.updatedAt = $now
    $State | Add-Member -NotePropertyName 'restoredAt' -NotePropertyValue $now -Force
    $State | Add-Member -NotePropertyName 'restoreErrors' -NotePropertyValue @($errors) -Force
    try { Write-StateFile $State } catch { [void]$errors.Add('state write: ' + $_.Exception.Message) }
    if ($errors.Count -gt 0) {
        return [ordered]@{
            ok = $false
            action = 'restore'
            restored = $false
            error = ('restore incomplete: ' + [string]$errors[0])
            at = $now
            errors = @($errors)
            restoredCount = $restored
        }
    }

    return [ordered]@{ ok = $true; action = 'restore'; restored = $true; at = $now; errors = @($errors); restoredCount = $restored }
}

function Invoke-Apply {
    param([int]$Level, [bool]$IsReconcile)

    $now = Get-NowMs
    $previous = Read-StateFile
    $previousActive = ($null -ne $previous -and [string]$previous.phase -eq 'active')

    if ($previousActive -and -not $IsReconcile) {
        # A state file from an earlier session was left behind (crash / reload).
        # Undo it before starting a new boost, so its baseline is not lost.
        $restoreAttempt = Invoke-RestoreState -State $previous
        if ($restoreAttempt.ok -ne $true) {
            return [ordered]@{
                ok = $false
                action = 'apply'
                error = ('could not restore the previous boost: ' + [string]$restoreAttempt.error)
                errors = @($restoreAttempt.errors)
            }
        }
        $previous = $null
        $previousActive = $false
    }

    $since = $now
    if ($previousActive -and $null -ne $previous.since) { $since = [int64]$previous.since }

    $hostStart = 0
    if ($script:HostPid -gt 0) {
        try { $hostStart = Get-ProcessStartMs (Get-Process -Id $script:HostPid -ErrorAction Stop) } catch { }
    }

    $errors = New-Object System.Collections.ArrayList
    $rows = @(Get-CimInstance Win32_Process -ErrorAction Stop)
    $tree = @(Get-DshTree -HostPid $script:HostPid -HostExe $script:HostExe -Rows $rows)
    $treeIds = New-Object 'System.Collections.Generic.HashSet[int]'
    foreach ($row in $tree) { [void]$treeIds.Add([int]$row.ProcessId) }
    $treeValid = $treeIds.Contains([int]$script:HostPid)
    if (-not $treeValid) { [void]$errors.Add('dsh-tree: host process was not found; process boost skipped') }

    $oldTargets = @{}
    $oldOthers = @{}
    if ($previousActive) {
        if ($previous.PSObject.Properties['targets'] -and $null -ne $previous.targets) {
            foreach ($item in @($previous.targets)) {
                if ($null -ne $item) { $oldTargets[[int]$item.pid] = $item }
            }
        }
        if ($previous.PSObject.Properties['others'] -and $null -ne $previous.others) {
            foreach ($item in @($previous.others)) {
                if ($null -ne $item) { $oldOthers[[int]$item.pid] = $item }
            }
        }
    }

    $desired = Get-DesiredPriorityClass $Level
    $targets = New-Object System.Collections.ArrayList

    foreach ($row in $tree) {
        $procId = [int]$row.ProcessId
        if ($procId -eq $PID) { continue }
        $startMs = Get-RowStartMs $row
        $name = ''
        if ($null -ne $row.Name) { $name = [string]$row.Name }
        $existing = $null
        if ($oldTargets.ContainsKey($procId)) {
            $candidate = $oldTargets[$procId]
            if ([int64]$candidate.start -eq [int64]$startMs) { $existing = $candidate }
        }
        if ($null -ne $existing) {
            [void]$targets.Add($existing)
            continue
        }
        $before = [DeepSeekBoostNative]::GetPriority($procId)
        if ($before -lt 0) { continue }
        $after = $before
        if ($desired -gt 0 -and (Get-PriorityRank $before) -lt (Get-PriorityRank $desired)) { $after = $desired }

        $ecoBeforeControl = -1
        $ecoBeforeState = -1
        $ecoAfterControl = -1
        $ecoAfterState = -1
        if ($Level -ge 1) {
            $ecoText = [DeepSeekBoostNative]::GetEco($procId)
            if ($ecoText.StartsWith('OK:')) {
                $parts = $ecoText.Split(':')
                $ecoBeforeControl = [int]$parts[1]
                $ecoBeforeState = [int]$parts[2]
                # Disable EcoQoS (control bit 0 = 1, state bit 0 = 0) without
                # clobbering any other documented control bits the process had.
                $ecoAfterControl = $ecoBeforeControl -bor 1
                $ecoAfterState = $ecoBeforeState -band (-bnot 1)
            }
        }
        [void]$targets.Add([pscustomobject][ordered]@{
            pid = $procId
            name = $name
            start = [int64]$startMs
            before = [int]$before
            after = [int]$after
            ecoBeforeControl = $ecoBeforeControl
            ecoBeforeState = $ecoBeforeState
            ecoAfterControl = $ecoAfterControl
            ecoAfterState = $ecoAfterState
        })
    }

    $others = New-Object System.Collections.ArrayList
    $seenOthers = New-Object 'System.Collections.Generic.HashSet[int]'
    if ($Level -ge 4 -and $treeValid) {
        $candidates = @(Get-OtherVisibleCandidates -TreeIds $treeIds -ProtectedNames $script:ProtectedNames -WindowsRoot $script:WindowsRoot)
        foreach ($candidate in $candidates) {
            $procId = [int]$candidate.pid
            [void]$seenOthers.Add($procId)
            $existing = $null
            if ($oldOthers.ContainsKey($procId)) {
                $old = $oldOthers[$procId]
                if ([int64]$old.start -eq [int64]$candidate.start) { $existing = $old }
            }
            if ($null -ne $existing) { [void]$others.Add($existing); continue }
            [void]$others.Add([pscustomobject][ordered]@{
                pid = $procId
                name = [string]$candidate.name
                start = [int64]$candidate.start
                before = [int]$candidate.before
                after = 16384
            })
        }
    } elseif ($Level -ge 4) {
        [void]$errors.Add('dsh-tree: other-app demotion skipped because the DeepSeek process tree was not found')
    }
    foreach ($key in $oldOthers.Keys) {
        if (-not $seenOthers.Contains([int]$key)) { [void]$others.Add($oldOthers[$key]) }
    }

    $isAc = ([DeepSeekBoostNative]::IsAcOnline() -eq 1)
    $bestPerformance = 'ded574b5-45a0-4f42-8737-46345c09c238'
    # The Win11 power-mode API is optional: a missing/failing call must never
    # break levels 1/2 (and Windows 10 has no such export).
    $configuredNow = ''
    $powerApiOk = $false
    try {
        $configuredNow = [DeepSeekBoostNative]::GetConfiguredAc()
        if ($configuredNow -match '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
            $powerApiOk = $true
        }
    } catch {
        $powerApiOk = $false
    }

    $powerBaseline = $configuredNow
    $prevPowerChanged = $false
    $prevPowerReason = ''
    if ($previousActive -and $null -ne $previous.power) {
        $storedBaseline = ''
        if ($null -ne $previous.power.before) { $storedBaseline = [string]$previous.power.before }
        if ($storedBaseline -match '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
            $powerBaseline = $storedBaseline
            $prevPowerChanged = ($previous.power.changed -eq $true)
        }
        if ($null -ne $previous.power.reason) { $prevPowerReason = [string]$previous.power.reason }
    }

    $wantPower = ($Level -ge 3) -and $isAc -and $powerApiOk
    $powerReason = ''
    if ($Level -lt 3) { $powerReason = 'level' }
    elseif (-not $isAc) { $powerReason = 'battery' }
    elseif (-not $powerApiOk) { $powerReason = 'unsupported' }

    $powerChanged = $prevPowerChanged
    $powerStatus = 'pending'
    $powerShouldSet = $false

    if ($wantPower) {
        if ($IsReconcile) {
            # Do not keep re-asserting the power mode. Only reflect whether the
            # value we wrote is still in place; a manual change wins.
            if ($prevPowerChanged -and $configuredNow -ieq $bestPerformance) {
                $powerChanged = $true
            } elseif ($prevPowerChanged) {
                $powerChanged = $false
                $powerBaseline = $configuredNow
                $powerReason = 'external'
                $powerStatus = 'skipped'
            } elseif ($prevPowerReason -eq 'battery' -and $configuredNow -ieq $powerBaseline -and $powerBaseline -ine $bestPerformance) {
                # AC power came back during the same focus session.
                $powerShouldSet = $true
                $powerChanged = $true
            } else {
                $powerChanged = $false
                $powerStatus = 'skipped'
                if ($powerReason -eq '') { $powerReason = 'reconcile-only' }
            }
        } else {
            if ($configuredNow -ieq $bestPerformance) {
                $powerChanged = ($powerBaseline -ine $bestPerformance)
            } else {
                $powerShouldSet = $true
                $powerChanged = ($powerBaseline -ine $bestPerformance)
            }
        }
    } else {
        # Do not touch the power mode. Keep ownership only if an earlier apply
        # set it; never infer ownership from the current value alone.
        if ($prevPowerChanged) {
            if ($configuredNow -ieq $bestPerformance) {
                $powerChanged = $true
                $powerStatus = 'pending'
            } else {
                $powerChanged = $false
                $powerBaseline = $configuredNow
                $powerReason = 'external'
                $powerStatus = 'skipped'
            }
        } else {
            $powerChanged = $false
            $powerStatus = 'skipped'
        }
    }

    # Write the intent (with original values) before touching anything.
    $plannedPower = [ordered]@{
        changed = $powerChanged
        before = $powerBaseline
        after = $bestPerformance
        effective = ''
        energySaver = $null
        status = 'pending'
        reason = $powerReason
    }
    $state = [ordered]@{
        version = 1
        phase = 'active'
        level = $Level
        since = $since
        updatedAt = $now
        hostPid = $script:HostPid
        hostStart = $hostStart
        hostExe = $script:HostExe
        targets = @($targets)
        others = @($others)
        power = $plannedPower
        errors = @()
    }
    Write-StateFile $state

    $priorityCount = 0
    $ecoCount = 0
    foreach ($target in $targets) {
        $procId = [int]$target.pid
        if ([int]$target.after -ne [int]$target.before) {
            $err = [DeepSeekBoostNative]::SetPriority($procId, [uint32]$target.after)
            if ($err -eq 0) { $priorityCount += 1 } else { [void]$errors.Add("priority [$procId]: $err") }
        }
        if ([int]$target.ecoAfterControl -ge 0) {
            $err = [DeepSeekBoostNative]::SetEco($procId, [uint32]$target.ecoAfterControl, [uint32]$target.ecoAfterState)
            if ($err -eq 0) { $ecoCount += 1 } else { [void]$errors.Add("eco [$procId]: $err") }
        }
    }

    $demoteCount = 0
    foreach ($other in $others) {
        if ([int]$other.after -ne [int]$other.before) {
            $err = [DeepSeekBoostNative]::SetPriority([int]$other.pid, [uint32]$other.after)
            if ($err -eq 0) { $demoteCount += 1 } else { [void]$errors.Add("demote [$($other.pid)]: $err") }
        }
    }

    $energySaver = Get-EnergySaverState
    $effective = ''
    if ($powerApiOk) {
        try { $effective = [DeepSeekBoostNative]::GetEffective() } catch { $effective = '' }
    }

    if ($powerShouldSet) {
        try {
            $rc = [DeepSeekBoostNative]::SetConfiguredAc($bestPerformance)
            if ($rc -ne 0) {
                $powerStatus = 'failed'
                $powerReason = "set-failed:$rc"
                $powerChanged = $false
                [void]$errors.Add("power set: $rc")
            }
        } catch {
            $powerStatus = 'failed'
            $powerReason = 'set-exception'
            $powerChanged = $false
            [void]$errors.Add('power set: ' + $_.Exception.Message)
        }
    }

    if ($powerStatus -eq 'pending') {
        if ($Level -lt 3) {
            $powerStatus = 'skipped'
            $powerReason = 'level'
        } elseif (-not $isAc) {
            $powerStatus = 'skipped'
            $powerReason = 'battery'
        } else {
            Start-Sleep -Milliseconds 250
            try { $effective = [DeepSeekBoostNative]::GetEffective() } catch { }
            $energySaver = Get-EnergySaverState
            if ($effective -ieq $bestPerformance) {
                $powerStatus = 'applied'
                $powerReason = ''
            } elseif ($energySaver -eq 1) {
                $powerStatus = 'overridden'
                $powerReason = 'energy-saver'
            } else {
                $powerStatus = 'failed'
                $powerReason = 'not-effective'
            }
        }
    }

    $powerFinal = [ordered]@{
        changed = $powerChanged
        before = $powerBaseline
        after = $bestPerformance
        effective = $effective
        energySaver = $energySaver
        status = $powerStatus
        reason = $powerReason
    }
    $state.power = $powerFinal
    $state.targets = @($targets)
    $state.others = @($others)
    $state.errors = @($errors)
    $state.updatedAt = Get-NowMs
    Write-StateFile $state

    $priorityClass = 'off'
    if ($Level -ge 4) { $priorityClass = 'high' } elseif ($Level -ge 1) { $priorityClass = 'aboveNormal' }

    return [ordered]@{
        ok = $true
        action = $(if ($IsReconcile) { 'reconcile' } else { 'apply' })
        level = $Level
        at = $now
        since = $since
        ac = $isAc
        counts = [ordered]@{ priority = $priorityCount; eco = $ecoCount; demote = $demoteCount }
        priorityClass = $priorityClass
        power = $powerStatus
        powerReason = $powerReason
        effectivePower = (Convert-EffectivePowerName $effective)
        energySaver = $energySaver
        errors = @($errors)
    }
}

# ---------------------------------------------------------------------------
# Native helpers
# ---------------------------------------------------------------------------

$nativeSource = @'
using System;
using System.Runtime.InteropServices;

public static class DeepSeekBoostNative {
    const uint PROCESS_SET_INFORMATION = 0x0200;
    const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    const int ProcessPowerThrottling = 4;

    [StructLayout(LayoutKind.Sequential)]
    struct THROTTLE { public uint Version; public uint ControlMask; public uint StateMask; }

    [StructLayout(LayoutKind.Sequential)]
    struct POWER_STATUS { public byte ACLineStatus; public byte BatteryFlag; public byte BatteryLifePercent; public byte SystemStatusFlag; public int BatteryLifeTime; public int BatteryFullLifeTime; }

    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetPriorityClass(IntPtr handle, uint cls);
    [DllImport("kernel32.dll")] static extern uint GetPriorityClass(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetProcessInformation(IntPtr handle, int cls, ref THROTTLE state, uint size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetProcessInformation(IntPtr handle, int cls, out THROTTLE state, uint size);
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out POWER_STATUS status);

    [DllImport("powrprof.dll")] static extern uint PowerGetUserConfiguredACPowerMode(out Guid guid);
    [DllImport("powrprof.dll")] static extern uint PowerSetUserConfiguredACPowerMode(ref Guid guid);
    [DllImport("powrprof.dll")] static extern uint PowerGetEffectiveOverlayScheme(out Guid guid);

    public static int GetPriority(int pid) {
        IntPtr handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (handle == IntPtr.Zero) { return -1; }
        try {
            uint cls = GetPriorityClass(handle);
            if (cls == 0) { return -1; }
            return unchecked((int)cls);
        } finally { CloseHandle(handle); }
    }

    public static int SetPriority(int pid, uint cls) {
        IntPtr handle = OpenProcess(PROCESS_SET_INFORMATION, false, pid);
        if (handle == IntPtr.Zero) { return Marshal.GetLastWin32Error(); }
        try {
            return SetPriorityClass(handle, cls) ? 0 : Marshal.GetLastWin32Error();
        } finally { CloseHandle(handle); }
    }

    public static string GetEco(int pid) {
        IntPtr handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (handle == IntPtr.Zero) { return "ERR:" + Marshal.GetLastWin32Error(); }
        try {
            THROTTLE state = new THROTTLE();
            state.Version = 1;
            bool ok = GetProcessInformation(handle, ProcessPowerThrottling, out state, (uint)Marshal.SizeOf(typeof(THROTTLE)));
            if (!ok) { return "ERR:" + Marshal.GetLastWin32Error(); }
            return "OK:" + state.ControlMask + ":" + state.StateMask;
        } finally { CloseHandle(handle); }
    }

    public static int SetEco(int pid, uint control, uint stateMask) {
        IntPtr handle = OpenProcess(PROCESS_SET_INFORMATION, false, pid);
        if (handle == IntPtr.Zero) { return Marshal.GetLastWin32Error(); }
        try {
            THROTTLE state = new THROTTLE();
            state.Version = 1;
            state.ControlMask = control;
            state.StateMask = stateMask;
            return SetProcessInformation(handle, ProcessPowerThrottling, ref state, (uint)Marshal.SizeOf(typeof(THROTTLE))) ? 0 : Marshal.GetLastWin32Error();
        } finally { CloseHandle(handle); }
    }

    public static string GetConfiguredAc() {
        Guid guid;
        uint rc = PowerGetUserConfiguredACPowerMode(out guid);
        if (rc != 0) { return "ERR:" + rc; }
        return guid.ToString("D");
    }

    public static int SetConfiguredAc(string value) {
        Guid guid = new Guid(value);
        return (int)PowerSetUserConfiguredACPowerMode(ref guid);
    }

    public static string GetEffective() {
        Guid guid;
        uint rc = PowerGetEffectiveOverlayScheme(out guid);
        if (rc != 0) { return "ERR:" + rc; }
        return guid.ToString("D");
    }

    public static int IsAcOnline() {
        POWER_STATUS status;
        if (!GetSystemPowerStatus(out status)) { return -1; }
        return status.ACLineStatus;
    }
}
'@

try {
    $raw = $env:DEEPSEEK_FOCUS_BOOST_PAYLOAD
    if ([string]::IsNullOrWhiteSpace($raw)) { throw 'missing DEEPSEEK_FOCUS_BOOST_PAYLOAD' }
    $json = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($raw))
    $payload = $json | ConvertFrom-Json
} catch {
    Write-JsonLine ([ordered]@{ ok = $false; action = $Action; error = ('payload: ' + $_.Exception.Message) })
    exit 0
}

if ([string]::IsNullOrWhiteSpace($Action)) { $Action = [string]$payload.action }

try {
    Add-Type -TypeDefinition $nativeSource -ErrorAction Stop
} catch {
    Write-JsonLine ([ordered]@{ ok = $false; action = $Action; error = ('native: ' + $_.Exception.Message) })
    exit 0
}

$script:HostPid = 0
try { if ($null -ne $payload.hostPid) { $script:HostPid = [int]$payload.hostPid } } catch { }
$script:HostExe = ''
try { if ($null -ne $payload.hostExe) { $script:HostExe = [string]$payload.hostExe } } catch { }
$script:StatePath = ''
try { if ($null -ne $payload.statePath) { $script:StatePath = [string]$payload.statePath } } catch { }
if ([string]::IsNullOrWhiteSpace($script:StatePath)) {
    $script:StatePath = Join-Path (Join-Path $env:LOCALAPPDATA 'DeepSeekFocus') 'boost-state.json'
}
$script:WindowsRoot = ''
try { if ($null -ne $payload.windowsRoot) { $script:WindowsRoot = [string]$payload.windowsRoot } } catch { }
if ([string]::IsNullOrWhiteSpace($script:WindowsRoot)) { $script:WindowsRoot = $env:SystemRoot }
$script:ProtectedNames = New-Object 'System.Collections.Generic.HashSet[string]'
try {
    if ($null -ne $payload.protectedNames) {
        foreach ($entry in @($payload.protectedNames)) {
            if ($null -ne $entry -and [string]$entry -ne '') { [void]$script:ProtectedNames.Add(([string]$entry).ToLowerInvariant()) }
        }
    }
} catch { }
$script:KeepPatterns = New-Object System.Collections.ArrayList
try {
    if ($null -ne $payload.keepProcesses) {
        foreach ($entry in @($payload.keepProcesses)) {
            $pattern = [string]$entry
            if ($pattern -ne '') { [void]$script:KeepPatterns.Add($pattern) }
        }
    }
} catch { }

$level = 0
try { if ($null -ne $payload.level) { $level = [int]$payload.level } } catch { }
if ($level -lt 0) { $level = 0 }
if ($level -gt 4) { $level = 4 }

try {
    switch ($Action.ToLowerInvariant()) {
        'probe' {
            $acValue = -1
            $effectiveGuid = ''
            $configuredAc = ''
            try { $acValue = [DeepSeekBoostNative]::IsAcOnline() } catch { }
            try { $effectiveGuid = [DeepSeekBoostNative]::GetEffective() } catch { }
            try { $configuredAc = [DeepSeekBoostNative]::GetConfiguredAc() } catch { }
            $state = Read-StateFile
            $statePhase = ''
            if ($null -ne $state -and $state.PSObject.Properties['phase']) { $statePhase = [string]$state.phase }
            Write-JsonLine ([ordered]@{
                ok = $true
                action = 'probe'
                at = (Get-NowMs)
                ac = ($acValue -eq 1)
                acKnown = ($acValue -ge 0)
                effectivePower = (Convert-EffectivePowerName $effectiveGuid)
                energySaver = (Get-EnergySaverState)
                configuredAc = $configuredAc
                statePhase = $statePhase
            })
        }
        'apply' {
            Write-JsonLine (Invoke-Apply -Level $level -IsReconcile $false)
        }
        'reconcile' {
            $current = Read-StateFile
            if ($null -eq $current -or [string]$current.phase -ne 'active') {
                Write-JsonLine (Invoke-Apply -Level $level -IsReconcile $false)
            } else {
                Write-JsonLine (Invoke-Apply -Level $level -IsReconcile $true)
            }
        }
        'restore' {
            $state = Read-StateFile
            Write-JsonLine (Invoke-RestoreState -State $state)
        }
        default {
            Write-JsonLine ([ordered]@{ ok = $false; action = $Action; error = 'unknown action' })
        }
    }
} catch {
    Write-JsonLine ([ordered]@{ ok = $false; action = $Action; error = ($_.Exception.Message) })
}
