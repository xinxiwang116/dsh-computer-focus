# Security policy

## Reporting a vulnerability

Please report security issues **privately** through GitHub's
[Report a vulnerability](https://github.com/xinxiwang116/dsh-computer-focus/security/advisories/new)
form (repository **Security → Advisories → Report a vulnerability**). Do not
open a public issue for a vulnerability that could close unintended processes,
force-kill a protected app, lose unsaved work, or expose local data.

Include the affected version, DSH version, Windows version, reproduction
steps and any relevant log excerpt. **Mask window titles, usernames, file paths
and other personal data first.** Only the latest release is supported.

## What this plugin is allowed to do

`dsh-computer-focus` is a local DeepSeek Harness plugin for Windows. To do its
job it:

- runs the bundled Windows PowerShell scripts (`win-watch.ps1`,
  `win-close.ps1`, `win-notify.ps1`, `win-boost.ps1`) as the current user;
- reads process metadata (PID, name, path, parent PID, start time, main window
  title), visible windows, Windows global media sessions and AC/power-mode
  state;
- sends `CloseMainWindow` / `WM_CLOSE` to selected visible apps, and only
  force-kills a target after a successful close request when `forceClose` is
  on;
- changes process priority, EcoQoS, AC keep-awake and the AC Windows power
  mode while full-power mode is active, then restores them;
- writes only `%LOCALAPPDATA%\DeepSeekFocus\boost-state.json` (plus `.bak` and
  a transient `.tmp` during atomic replacement) to persist full-power restore
  data;
- serves state, preview, save, clear-history and test-reminder actions through
  the owner-only local DSH route `/api/deepseek-focus`.

It does not make external network requests, install services/scheduled tasks,
disable security software, use Realtime priority, or upload window titles or
media metadata. Window titles and media titles stay in host memory only.

## Safe testing

Use **Preview mode** while trying changes. It does not close apps, show
reminders or apply full-power mode. Keep `forceClose` off unless you accept
that unsaved changes may be lost. When reporting an issue, redact personal
window titles and paths.
