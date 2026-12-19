# Close a batch of visible windows gracefully, optionally forcing the ones
# that ignored WM_CLOSE after the grace period. Targets arrive base64-encoded
# as UTF-8 JSON in DEEPSEEK_FOCUS_CLOSE_JSON_BASE64.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

try {
    $raw = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([string]$env:DEEPSEEK_FOCUS_CLOSE_JSON_BASE64))
    $request = $raw | ConvertFrom-Json
    $targets = @($request.targets)
    $graceMs = 1200
    if ($null -ne $request.graceMs) { $graceMs = [int]$request.graceMs }
    if ($graceMs -lt 200) { $graceMs = 200 }
    if ($graceMs -gt 5000) { $graceMs = 5000 }
    $force = ($request.force -eq $true)

    $records = New-Object System.Collections.ArrayList
    foreach ($target in $targets) {
        $targetId = [int]$target.pid
        $record = [ordered]@{
            pid = $targetId
            name = [string]$target.name
            requested = $false
            alreadyExited = $false
            exited = $false
            forced = $false
            error = ''
            start = [int64]0
        }
        $identityOk = $true
        $proc = Get-Process -Id $targetId -ErrorAction SilentlyContinue
        if ($null -eq $proc) {
            $record.alreadyExited = $true
            $record.exited = $true
        } else {
            $expected = [string]$target.name
            $actualName = ''
            try { $actualName = [string]$proc.ProcessName } catch { }
            if ($expected -ne '' -and $actualName -ine $expected) {
                $record.error = 'process-name-mismatch'
                $identityOk = $false
            }
            # PID alone is not identity: Windows can reuse a PID after a fast
            # exit. When the watcher supplied the original start time, require
            # it to still match before requesting a close or forcing a kill.
            $expectedStart = [int64]0
            if ($target.PSObject.Properties['start'] -and $null -ne $target.start) {
                try { $expectedStart = [int64]$target.start } catch { $expectedStart = [int64]0 }
            }
            $record.start = $expectedStart
            if ($identityOk -and $expectedStart -gt 0) {
                $actualStart = [int64]0
                try { $actualStart = [int64]([DateTimeOffset]$proc.StartTime).ToUnixTimeMilliseconds() } catch { }
                if ($actualStart -le 0) {
                    $record.error = 'process-identity-unverified'
                    $identityOk = $false
                } elseif ([Math]::Abs($actualStart - $expectedStart) -ge 2000) {
                    $record.error = 'process-identity-changed'
                    $identityOk = $false
                }
            }
            if ($identityOk) {
                try {
                    $record.requested = [bool]$proc.CloseMainWindow()
                    if (-not $record.requested) { $record.error = 'no-window-to-close' }
                } catch {
                    $record.error = $_.Exception.Message
                }
            }
        }
        [void]$records.Add($record)
    }

    $deadline = [DateTime]::UtcNow.AddMilliseconds($graceMs)
    while ([DateTime]::UtcNow -lt $deadline) {
        $stillOpen = $false
        foreach ($record in $records) {
            if ($record.exited) { continue }
            $alive = Get-Process -Id $record.pid -ErrorAction SilentlyContinue
            if ($null -eq $alive) {
                $record.exited = $true
            } else {
                $stillOpen = $true
            }
        }
        if (-not $stillOpen) { break }
        Start-Sleep -Milliseconds 100
    }

    if ($force) {
        foreach ($record in $records) {
            if ($record.exited) { continue }
            # Only force a target that accepted a graceful close request and
            # still has the same name/start time. Identity failures (including
            # a PID reuse) must never fall through to Stop-Process.
            if ($record.requested -ne $true -or $record.error -ne '') { continue }
            $alive = Get-Process -Id $record.pid -ErrorAction SilentlyContinue
            if ($null -ne $alive) {
                $sameIdentity = $true
                try {
                    if ([string]$alive.ProcessName -ine [string]$record.name) { $sameIdentity = $false }
                } catch { $sameIdentity = $false }
                if ($sameIdentity) {
                    $expectedStart = [int64]$record.start
                    if ($expectedStart -gt 0) {
                        $actualStart = [int64]0
                        try { $actualStart = [int64]([DateTimeOffset]$alive.StartTime).ToUnixTimeMilliseconds() } catch { }
                        if ($actualStart -le 0 -or [Math]::Abs($actualStart - $expectedStart) -ge 2000) { $sameIdentity = $false }
                    }
                }
                if (-not $sameIdentity) {
                    $record.error = 'process-identity-changed'
                    continue
                }
                try {
                    Stop-Process -Id $record.pid -Force -ErrorAction Stop
                    $record.forced = $true
                } catch {
                    $record.error = $_.Exception.Message
                }
            }
        }
        # Stop-Process returns before Windows has finished tearing down a UWP
        # process. Poll briefly so "exited" reflects the real outcome instead
        # of reporting a successful kill as still pending.
        $forceDeadline = [DateTime]::UtcNow.AddMilliseconds(2500)
        while ([DateTime]::UtcNow -lt $forceDeadline) {
            $anyForcedOpen = $false
            foreach ($record in $records) {
                if (-not $record.exited -and $record.forced -eq $true) {
                    if ($null -eq (Get-Process -Id $record.pid -ErrorAction SilentlyContinue)) {
                        $record.exited = $true
                    } else {
                        $anyForcedOpen = $true
                    }
                }
            }
            if (-not $anyForcedOpen) { break }
            Start-Sleep -Milliseconds 100
        }
        foreach ($record in $records) {
            if (-not $record.exited -and $null -eq (Get-Process -Id $record.pid -ErrorAction SilentlyContinue)) {
                $record.exited = $true
            }
        }
    }

    $payload = [ordered]@{ ok = $true; results = @($records) }
} catch {
    $payload = [ordered]@{ ok = $false; error = $_.Exception.Message; results = @() }
}
[Console]::Out.Write(($payload | ConvertTo-Json -Depth 6 -Compress))
