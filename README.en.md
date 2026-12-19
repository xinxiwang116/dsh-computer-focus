# DeepSeek Computer Focus

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Platform: Windows](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D4.svg)](#install) [![DSH: 0.3.x](https://img.shields.io/badge/DeepSeek%20Harness-0.3.x-4D6BFE.svg)](package.json)

<p align="center">
  <img src="docs/images/banner.png" alt="DeepSeek Computer Focus — when DeepSeek starts working, clear the Windows desktop" width="100%">
</p>

[中文 README](README.md) · [MIT License](LICENSE)

**When DeepSeek starts working, Windows desktop gets out of its way.** Any running conversation triggers focus after about 0.9 seconds: games, idle media players and other visible windows outside your keep list receive a normal close request; anything playing is kept and gets a native Windows reminder instead. Focus ends when all agents are idle. An optional, reversible **full-power mode** can also lend DeepSeek more local resources while it works.

> [!WARNING]
> **This plugin closes windows. On first install it starts in preview mode: it only scans and records, closing nothing and showing no reminders.**  
> Open **Settings → Computer focus**, click **Preview scan** (or wait for the next task), review what would be closed or kept, and only then turn off **Preview mode** and save. In live mode the default is a normal `WM_CLOSE` request, not a forced kill — but apps may still close without prompting to save. Turning on **Force-quit apps that do not exit** makes unsaved data loss possible.

> This is an unofficial project, not affiliated with or endorsed by DeepSeek. Windows 10 / 11 only.

## Features

- **Automatic focus**: enters about 0.9 s after any DSH agent becomes `running`; exits when every agent is `idle`. Work already running at first install is left alone until the next work transition.
- **Classification**: games, idle media apps and other unkept visible apps get a normal close request; playing media is kept and gets a native reminder; Windows processes, the DeepSeek process tree and your keep list are always protected.
- **Preview mode**: closes nothing and shows no popups; lists whether each visible app would be closed, kept, reminded or skipped, and records it under Recent activity. Preview uses the draft settings on the page without saving them.
- **Editable keep list**: browsers, common editors, Office, terminals, file managers and chat/meeting apps are kept by default. Add or remove processes in Advanced settings, or click **Add to keep** in the preview list.
- **Playback-aware**: uses the Windows global media session (GSMTC / SMTC) and only treats an app as playing when its session says `Playing`. If any playback status cannot be read, media apps are skipped rather than closed.
- **Full-power mode (off by default)**: levels 0–4 lend DeepSeek process priority, AC power mode and awake-while-on-AC during focus, and restore what it changed afterwards.
- **In-memory history**: at most 60 recent activity entries and the latest scan, cleared on reload/uninstall; no log files.
- **Chinese and English UI**, following the DSH language; native Windows reminders do not block the chat.

## Screenshots

Only the DSH settings panel is shown below; the real session sidebar, chat and paths were cropped out.

<p align="center">
  <img src="docs/images/overview.png" alt="Settings → Computer focus: automatic focus, preview mode, close other visible apps and force close switches" width="760">
  <br><em>Settings: preview mode on and forced close off by default</em>
</p>

<p align="center">
  <img src="docs/images/advanced.png" alt="Advanced settings: keep list, extra games and media processes, delays" width="760">
  <br><em>Advanced settings: keep list and scan timing</em>
</p>

<p align="center">
  <img src="docs/images/boost.png" alt="Full-power mode: effort slider and applied status" width="760">
  <br><em>Full-power mode: the 0–4 effort slider and per-item status</em>
</p>

## Install

**Requirements**: Windows 10 / 11, Windows PowerShell 5.1, DeepSeek Harness `^0.3.0-rc.4` (tested on `0.3.0-rc.4`; 0.3.x). No third-party dependencies and no build step.

### In DSH (recommended)

1. Open **Plugins → Add plugin** in the sidebar (some versions label it **Install a third-party plugin** under the “…” menu).
2. Enter the GitHub spec pinned to the release tag:
   ```text
   github:xinxiwang116/dsh-computer-focus#v0.1.0
   ```
   or the full URL `https://github.com/xinxiwang116/dsh-computer-focus`.
3. Confirm install/enable, then open **Settings → Computer focus**.

> Installing from GitHub runs `git ls-remote` first, so `git` must be installed and github.com reachable. If GitHub is slow or you have no Git, use the Release archive below.

### From the Release archive (no Git needed)

1. Download `dsh-computer-focus-0.1.0.tgz` from [Releases](https://github.com/xinxiwang116/dsh-computer-focus/releases).
2. In **Plugins → Add plugin**, enter the absolute local path of the `.tgz` (or select it if the UI offers a file picker).
3. Enable it and open **Settings → Computer focus**.

### CLI

Requires `dsh` on `PATH` and a working Git installation; the desktop profile is `desktop`.

```sh
dsh plugin --profile desktop add github:xinxiwang116/dsh-computer-focus#v0.1.0
```

For a local development checkout:

```sh
dsh plugin --profile desktop add C:\path\to\dsh-computer-focus
```

## First run

1. Open **Settings → Computer focus**. Confirm **Preview mode** is on and **Force-quit apps that do not exit** is off (the defaults), and **Full-power mode** is off.
2. Click **Preview scan**, or let DeepSeek start its next task. Each visible app is listed as close / remind / keep / skip with its reason. **Add to keep** adds that process to the keep list; Advanced settings lets you edit the keep list, extra games/media processes and timing.
3. Add things you need while working — OBS/recording tools, chat apps, editors with unsaved changes — to the keep list.
4. Once the list looks right, turn **Preview mode** off, review **Close other visible apps**, **Force-quit apps that do not exit** and **Popup reminder for playback**, and click **Save settings**. Saving reloads the plugin and clears preview results; if DeepSeek is working at that moment, focus re-enters with the new settings.
5. During a live session the page shows “Focusing” and an input-dock status pill appears; focus ends automatically when all work is idle.

| Setting | Preview mode | Live focus |
|---|---|---|
| Closing apps | Not executed; records “would close” | Sends a normal close request; only force-ends if “force close” is on and the app still hasn't exited |
| Playback reminder | Not shown; records “would remind” | Native Windows reminder; the playing app stays open |
| Full-power mode | Not applied; preview status only | Applied at the chosen level, then restored |
| Recent activity | Preview results | Actual close/remind/failure results |

## Rules

| App type | How it is detected | What happens |
|---|---|---|
| System / DeepSeek processes | Inside the Windows directory, shell/security process names, or the DSH process tree (host, descendants; launching ancestors are protected individually) | Always kept |
| Keep list | Browsers, common editors, Office, terminals, file managers, chat/meeting apps, etc.; editable | Kept; if playing, only reminded |
| Games | Built-in game/launcher names, common install paths, or “extra games” | Normal close request |
| Music / video apps | Built-in media-player names or “extra media” | Session says `Playing`: remind and keep; otherwise close; unknown media state: skip |
| Other visible apps | Visible main window on the current desktop, outside Windows, not protected | Close when **Close other visible apps** is on; otherwise keep |

Playback comes from Windows global media sessions (GSMTC / SMTC). A player that does not report a Windows session may look idle; add it to the keep list. If reading any session's playback status fails, media apps are treated as unknown and skipped (with a warning) rather than closed.

**Game rules take precedence over playback state**: a process matching a game rule (or a game-path hint) gets a close request even if it reports a media session.

## Full-power mode

The **Effort level** slider (Off / Light / Standard / Strong / Extreme, `boost.level` 0–4, **default 0**) controls how much of the computer is lent to DeepSeek during focus. It is optional and independent of desktop cleanup.

| Level | Effects |
|---|---|
| 0 Off | No resource changes (default) |
| 1 Light | DeepSeek process tree → Above normal; turns off EcoQoS power throttling for those processes |
| 2 Standard | Light + keep the system awake on AC (only blocks idle sleep, not manual sleep or lid close) |
| 3 Strong | Standard + switch the Windows AC power mode to Best performance |
| 4 Extreme | Strong + DeepSeek process tree → High; other visible, non-system, non-kept apps → Below normal |

- Applied asynchronously after focus begins; restored on focus exit, unexpected watcher exit, plugin unload or next startup if an active state file was left behind. Leftover state from an unclean exit is restored at startup.
- State file: `%LOCALAPPDATA%\DeepSeekFocus\boost-state.json`. It records what will change and the previous values; restore only rolls back items whose current value still equals the applied value, so your manual changes are not overwritten.
- Only the AC portion of the power mode is changed. On battery, DC settings are untouched. **If DSH is force-killed and never restarted, the AC power mode may remain Best performance; the next DSH start restores it, or change it manually in Windows power settings.**
- The state file assumes one DSH instance; don't run multiple DSH instances with full-power mode enabled.
- It does not install services, scheduled tasks or startup entries; does not disable Defender, system services, memory, page file, network settings or notifications; and never uses Realtime priority.
- If Windows “Always use energy saver” is on, it overrides Best performance; the page says so — turn it off under **Settings → System → Power & battery → Energy saver**.
- A failed step never blocks desktop focus; the page reports what did not apply. **Restore now** undoes this session's boost manually. Keep-awake or scan failures are shown as warnings.
- **DeepSeek reasoning happens in the cloud.** Local boost mainly helps tool execution, file/test work, UI and round-trips; it does not make the cloud model think faster.

## Safety and recovery boundaries

- **Reads process metadata, acts only on visible windows**: to determine parentage and protection, it reads process IDs, names, paths, parent IDs and start times (including metadata for background/other-user processes). It only closes or demotes processes with a visible main window on the current desktop; background services and tray apps are not targeted.
- **Always protected**: processes in the Windows directory, shell/input/security processes, DeepSeek processes, Electron helpers and process descendants of the DSH host. When the host runs on a generic runtime such as `node.exe`, only its process tree is protected, not every process using the same executable.
- **Gentle by default**: sends a normal close request (`CloseMainWindow` / WM_CLOSE) so apps can show a save prompt. **This is not a guarantee against data loss** — some apps close without asking. Only when **Force-quit apps that do not exit** is enabled and an app accepted the normal close request but remains alive after the grace period does it call `Stop-Process -Force`. Before both the request and any force-kill, process name and start time are checked again to reject PID reuse.
- **Playing media means keep + remind**: each playback item is reminded once per focus session; media is never paused or closed automatically; game rules take precedence (see above). Lock, sleep, exit or agent completion does not reopen closed apps.
- **Never reopens apps**: leaving focus stops scanning, stops reminders and restores boosted settings only; closed apps stay closed.
- **Restores settings, not windows**: only values still equal to the applied ones are rolled back; manual changes made in between are left alone.
- **Force-close risk**: `forceClose` is off by default; enabling it can lose unsaved work. Only turn it on if you accept that risk.

## Privacy and data

- **No network calls, no telemetry**: the plugin makes no external network requests and never uploads process lists, window titles or media metadata. The browser half only calls the owner-only local DSH route `/api/deepseek-focus`.
- **Titles stay in memory**: the latest scan, preview, up to 60 recent activity items and reminder records live in host memory and are cleared on reload/unload; no log file is written. **Recent activity can contain real window titles — clear it or mask window titles, usernames and paths before sharing screenshots or logs.**
- **Only persisted file**: when full-power mode has been used, `%LOCALAPPDATA%\DeepSeekFocus\boost-state.json` (plus `.bak` / temporary `.tmp`) stores process IDs/names/start times and priority/EcoQoS/power-mode restore data; it contains no window titles, media metadata or chat content.
- **Settings**: preferences live in the DSH profile's `deepseek-focus` config row; the scanned window list is not stored there.

## Update and uninstall

- **Update**: GitHub installs do not auto-update. Download the new Release archive, uninstall the old version in Plugins and install the new one; a local directory install can be updated by replacing files and reloading/restarting.
- **Uninstall**: **Plugins → Installed → DeepSeek Computer Focus → Uninstall**. Do this while DeepSeek is idle. Uninstalling stops focus and attempts to restore full-power changes; it never reopens closed apps.
- Possible leftovers:
  - `%LOCALAPPDATA%\DeepSeekFocus\boost-state.json` (restore record; a clean uninstall marks it restored and it can be deleted manually if you won't reinstall). If DSH exited uncleanly, keep it for next-start recovery.
  - An override for `id: deepseek-focus` in your profile's `cordis.patch.yml`. Uninstalling does not edit the user patch layer; remove that entry manually if you no longer need it.
- Uninstalling or leaving focus never reopens apps that were closed.

## Configuration

The settings page writes through DSH's `configEditor` to the current profile's `deepseek-focus` row. You can also edit that row directly:

| Field | Default | Meaning |
|---|---|---|
| `enabled` | `true` | Master switch for automatic focus |
| `dryRun` | `true` | First-install preview: no closes or reminders, only records results; set `false` and save after reviewing |
| `closeOtherApps` | `true` | Close other visible apps not in the keep list |
| `forceClose` | `false` | Force-end apps that accepted a normal close but are still running (may lose unsaved work) |
| `showReminders` | `true` | Native reminder while media is playing; when false, playing apps are still kept but no popup or reminder record is made |
| `enterDelayMs` | `900` | Delay after DeepSeek starts working before focus (200–15000) |
| `pollIntervalMs` | `4000` | Scan interval during focus (2000–30000) |
| `keepProcesses` | Built-in work list | Process names to keep (no `.exe`; supports `*` / `?`) |
| `extraGames` | `[]` | Extra process names to treat as games |
| `extraMedia` | `[]` | Extra process names to treat as media |
| `boost.level` | `0` | Full-power effort: 0 off (default) / 1 Light / 2 Standard / 3 Strong / 4 Extreme |

## How it works

- Host half listens to DSH `agent/status` / `agent/disposed`: any `running` agent schedules focus; when all are `idle`, it exits. Agents already running at first load do not trigger cleanup; a reload caused by saving settings within 15 seconds re-enters focus for still-running agents.
- During focus a hidden `powershell.exe` watcher (`win-watch.ps1`) reads visible windows, parentage and Windows media sessions every `pollIntervalMs` and prints one JSON line. Scan timeout or process-list failure never closes anything; failed media reads skip media apps.
- Closing is batched by `win-close.ps1`; the same process is not asked to close twice within 20 seconds. `win-notify.ps1` shows a topmost native Windows message box without blocking DSH.
- Full-power mode is applied by `win-boost.ps1`: `apply` records prior values and applies the level, `reconcile` picks up new children/visible apps on scans, `restore` rolls back item by item, `probe` only reads AC/power state. Keep-awake is held by the watcher thread with `SetThreadExecutionState` (level 2+, on AC) and dropped when the watcher exits.
- Client half (`client.js`) talks only to the owner-only exact Fetch route `/api/deepseek-focus` for state, preview, save, clear-history and test reminder. Preview submits draft settings for classification only; nothing is saved by preview.

## Limitations

- Never restarts or reopens closed apps; does not change startup entries or background services.
- Tray-only players with no main window are not targeted, though an actively playing Windows session still triggers a reminder.
- Game detection is name/path/list based and cannot recognise every new game or anti-cheat process; add unknown ones under Extra games.
- A player without a Windows media session may look idle and should be added to the keep list.
- Full-power mode relies on non-admin process priority, EcoQoS and power-mode APIs; policy or OEM drivers may reject individual items, which are then reported as partial.
- Levels 1–2 use only priority, EcoQoS and keep-awake. Levels 3–4 use the Windows 11 power-mode API; on Windows 10 or when unavailable, the power part is skipped and other items still apply.
- Best performance can be overridden by Windows “Always use energy saver”; turn it off for level 3+ to take effect.
- Requires Windows PowerShell 5.1. Windows only.

## Development and tests

No dependencies; use Node.js 22+ for the pure unit tests:

```sh
node --check index.js
node --check focus-core.js
node --check client.js
node --test tests/core.test.mjs tests/client.test.mjs
```

On Windows you can also run the opt-in close-guard integration test. Compile `tests/FocusTestTarget.cs` into a temporary exe — it is deliberately named `notepad.exe` so a running focus plugin leaves the scratch window alone; **it is not the real Notepad** — and point `FOCUS_DUMMY_EXE` at it:

```powershell
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$dummy = Join-Path $env:TEMP 'notepad.exe'
& $csc /nologo /target:winexe /r:System.Windows.Forms.dll /r:System.Drawing.dll /out:$dummy tests\FocusTestTarget.cs
$env:FOCUS_DUMMY_EXE = $dummy
node --test tests/win-close.integration.test.mjs
```

| File | Role |
|---|---|
| `package.json` | DSH bundle/client manifest, version and repository metadata |
| `cordis.patch.yml` | Inserts the `deepseek-focus` row and safe defaults |
| `index.js` | Host: lifecycle, preview, save, scan/close orchestration, full-power mode |
| `focus-core.js` | Pure settings normalization, classification and protection rules |
| `client.js` | Browser half: settings page, status pill, EN/ZH dictionaries |
| `win-watch.ps1` | Read-only scan: visible windows, Win32 process tree, media sessions, keep-awake |
| `win-close.ps1` | Guarded close: normal request, identity re-check, optional force |
| `win-notify.ps1` | Native Windows reminder dialog |
| `win-boost.ps1` | Full-power apply, reconcile and item-by-item restore |
| `tests/` | Node tests and the opt-in Windows close-guard integration test |
| `docs/images/` | Cropped/redacted UI screenshots and banner |

## License

[MIT](LICENSE) © 2026 xinxiwang116
