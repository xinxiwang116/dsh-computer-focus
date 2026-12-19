# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-19

First public release.

### Added

- Automatic Windows focus while DeepSeek Harness agents are working: normal
  close requests for games, idle media apps and other visible apps outside the
  keep list.
- Playback-aware handling via Windows global media sessions: playing apps stay
  open and show a native reminder instead of being closed.
- Preview mode, per-app decision reasons, editable keep list and extra
  game/media process lists.
- Configurable full-power mode (levels 0–4) for process priority, EcoQoS,
  AC keep-awake and power mode, with saved-state rollback and startup recovery.
- Chinese and English settings UI, native reminder dialog and input-dock status
  pill.
- Node unit tests; opt-in Windows integration tests for the close-identity and
  force-close guards.

### Safety

- First install starts in preview mode with full-power mode off and forced
  close disabled.
- Chat and meeting apps are in the default keep list.
- The process-tree protection no longer expands down from launching ancestors
  (such as `explorer.exe`).
- Close requests and force-close re-check process name and start time to reject
  PID reuse; a name mismatch can never fall through to `Stop-Process -Force`.
- Per-session playback-status read failures now mark media state unknown and
  skip closing media apps.
- Extreme-mode demotion respects the user's keep list.
- README documents remaining risks and recovery boundaries explicitly.
