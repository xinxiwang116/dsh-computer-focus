/**
 * Pure settings normalization and scan classification for DeepSeek focus.
 *
 * The Host owns the Windows I/O; this module decides what should happen to the
 * visible applications reported by a scan. Keeping the policy pure makes the
 * safety boundaries testable without touching a real desktop.
 *
 * @module dsh-computer-focus/core
 */

/** Visible work tools that stay open unless the user removes them from the keep list. */
export const DEFAULT_KEEP_PROCESSES = [
  // Browsers are commonly part of research and web-app workflows.
  'msedge', 'chrome', 'firefox', 'brave', 'opera', 'vivaldi', 'arc',
  // Editors and office documents: closing these could interrupt unsaved work.
  'code', 'code - insiders', 'cursor', 'devenv', 'idea64', 'pycharm64', 'webstorm64',
  'goland64', 'clion64', 'rider64', 'rustrover64', 'sublime_text', 'notepad++', 'notepad',
  'notepad3', 'obsidian', 'typora', 'winword', 'excel', 'powerpnt', 'wps', 'et', 'wpp',
  'onenote', 'onenoteim',
  // Terminals and file-management utilities.
  'windowsterminal', 'wt', 'pwsh', 'powershell', 'powershell_ise', 'cmd', 'conhost',
  'openconsole', 'mintty', 'wezterm-gui', 'alacritty', 'tabby', 'hyper', 'explorer',
  'everything', 'everything64',
  // Small built-in work accessories.
  'snippingtool', 'screensketch', 'screenclippinghost', 'calculator', 'calculatorapp',
  // Chat, calling and meeting apps: never close these without an explicit opt-in.
  'wechat', 'weixin', 'qq', 'tim', 'feishu', 'lark', 'dingtalk', 'wxwork', 'wecom',
  'wemeetapp', 'tencentmeeting', 'slack', 'discord', 'teams', 'ms-teams', 'zoom',
  'telegram', 'telegramdesktop', 'signal', 'whatsapp', 'skype', 'notion',
]

/** Processes whose only job is a game or a game launcher. */
export const DEFAULT_GAME_PROCESSES = [
  'steam', 'steamwebhelper', 'gameoverlayui', 'steamerrorreporter',
  'epicgameslauncher', 'epicwebhelper', 'battle.net', 'battle.net helper', 'battlenet',
  'riotclientservices', 'riotclientux', 'riotclientuxrender', 'riotclientcrashhandler',
  'riotclient', 'leagueclient', 'leagueclientux', 'leagueclientuxrender', 'league of legends',
  'valorant', 'valorant-win64-shipping', 'wegame', 'wegamehelper', 'tgp_daemon', 'xboxpcapp',
  'genshinimpact', 'yuanshen', 'starrail', 'zenlesszonezero', 'bh3', 'honkaiimpact3',
  'wutheringwaves', 'narakabladepoint', 'deltaforceclient-win64-shipping',
  'minecraftlauncher', 'minecraft.windows', 'minecraft', 'robloxplayerbeta', 'robloxplayer',
  'fortniteclient-win64-shipping', 'overwatch', 'r5apex', 'apex legends', 'cs2', 'dota2',
  'gta5', 'gta5_enhanced', 'rdr2', 'cyberpunk2077', 'eldenring', 'witcher3', 'bg3',
  'bg3_dx11', 'fallout4', 'skyrimse', 'monsterhunterworld', 'monsterhunterwilds',
  'destiny2', 'warframe.x64', 'rocketleague', 'amongus', 'stardewvalley', 'terraria',
  'escapefromtarkov', 'tslgame', 'crossfire', 'dnf', 'qqspeed', 'snowbreak',
  'snowbreakcontent', 'endfield',
]

/** Install locations that strongly imply a game even when the executable name is generic. */
export const GAME_PATH_HINTS = [
  '\\steamapps\\common\\', '\\steamapps\\workshop\\', '\\epic games\\', '\\riot games\\',
  '\\gog galaxy\\games\\', '\\gog games\\', '\\xboxgames\\', '\\ea games\\', '\\ea sports\\',
  '\\ubisoft game launcher\\games\\', '\\battle.net\\games\\', '\\wegameapps\\',
  '\\program files\\games\\', '\\program files (x86)\\games\\', '\\games\\',
]

/** Music, video, streaming and other media players that get the playback check. */
export const DEFAULT_MEDIA_PROCESSES = [
  'spotify', 'cloudmusic*', 'neteasecloudmusic', 'qqmusic*', 'qmgamerecommendtips64',
  'kugou*', 'kwmusic*', 'kuwo*', 'baidumusic*', 'itunes', 'applemusic',
  'foobar2000', 'musicbee', 'aimp', 'winamp', 'music.ui', 'zunemusic',
  'potplayer*', 'vlc', 'mpv', 'mpvnet', 'wmplayer', 'mediaplayer', 'video.ui', 'zunevideo',
  'qyclient*', 'qyplayer*', 'iqiyi*', 'qqlive*', 'youku*', 'douyin*', 'tiktok*',
  'bilibili*', 'mgtv*', 'hunantv*', 'xmp', 'thunderplayer*', 'douyu*', 'huya*', 'kuaishou*',
]

/**
 * Windows shell, input and security processes that must never be asked to exit.
 * Executables under the Windows directory are protected independently of this list.
 */
export const PROTECTED_PROCESS_NAMES = [
  'system', 'system idle process', 'registry', 'memory compression', 'smss', 'csrss',
  'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'fontdrvhost', 'dwm', 'sihost',
  'taskhostw', 'ctfmon', 'explorer', 'shellexperiencehost', 'startmenuexperiencehost',
  'searchhost', 'searchapp', 'searchindexer', 'searchprotocolhost', 'searchfilterhost',
  'textinputhost', 'runtimebroker', 'applicationframehost', 'shellhost', 'lockapp',
  'systemsettings', 'spoolsv', 'audiodg', 'msmpeng', 'nissrv', 'securityhealthservice',
  'securityhealthsystray', 'smartscreen', 'widgetservice', 'widgets', 'backgroundtaskhost',
  'startmenuexperiencehost',
]

const DEFAULT_ENTER_DELAY_MS = 900
const DEFAULT_POLL_INTERVAL_MS = 4000
/** Full-power ("全力模式") intensity. 0 = off; each level adds one kind of effort. */
export const BOOST_LEVEL_NAMES = Object.freeze(['off', 'light', 'standard', 'strong', 'extreme'])
export const DEFAULT_BOOST_LEVEL = 0
const MAX_LIST_ITEMS = 500
const MAX_PATTERN_LENGTH = 120

const patternCache = new Map()

/** A user-entered process pattern, normalized for case-insensitive matching. */
export function normalizePattern(value) {
  return String(value ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^.*[\\/]/, '')
    .replace(/\.exe$/i, '')
    .trim()
    .toLowerCase()
    .slice(0, MAX_PATTERN_LENGTH)
}

/** Normalize the basename of one process (without `.exe`). */
export function normalizeProcessName(value) {
  return normalizePattern(value)
}

function normalizeList(value, fallback) {
  if (!Array.isArray(value)) return [...fallback]
  const output = []
  const seen = new Set()
  for (const raw of value) {
    const item = normalizePattern(raw)
    if (!item || seen.has(item)) continue
    seen.add(item)
    output.push(item)
    if (output.length >= MAX_LIST_ITEMS) break
  }
  return output
}

function normalizeBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function clampInt(value, min, max, fallback) {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, Math.trunc(number)))
}

/** Normalize the nested `boost` settings object; missing input uses the default level. */
export function normalizeBoost(input) {
  const raw = input !== null && typeof input === 'object' ? input : {}
  return { level: clampInt(raw.level, 0, BOOST_LEVEL_NAMES.length - 1, DEFAULT_BOOST_LEVEL) }
}

/**
 * What a boost level means, exactly. Kept pure so the host, the preview copy
 * and the tests agree on the ladder:
 *   1 轻   — DeepSeek process tree AboveNormal + EcoQoS off
 *   2 标准 — 1 + keep the system awake while on AC
 *   3 强   — 2 + AC power mode "best performance"
 *   4 极限 — 3 + DeepSeek tree High, other visible apps BelowNormal
 */
export function boostPlan(level) {
  const value = clampInt(level, 0, BOOST_LEVEL_NAMES.length - 1, 0)
  return {
    level: value,
    name: BOOST_LEVEL_NAMES[value],
    en: value > 0,
    priorityClass: value >= 4 ? 'high' : value >= 1 ? 'aboveNormal' : 'off',
    eco: value >= 1,
    awake: value >= 2,
    power: value >= 3,
    demoteOthers: value >= 4,
  }
}

/** Fill defaults, clamp inputs and normalize process-name lists from the plugin config. */
export function normalizeSettings(input) {
  const raw = input !== null && typeof input === 'object' ? input : {}
  return {
    enabled: normalizeBool(raw.enabled, true),
    // First run is a preview. Closing apps is an explicit opt-in after the
    // user has reviewed the list and saved the setting.
    dryRun: normalizeBool(raw.dryRun, true),
    closeOtherApps: normalizeBool(raw.closeOtherApps, true),
    forceClose: normalizeBool(raw.forceClose, false),
    showReminders: normalizeBool(raw.showReminders, true),
    enterDelayMs: clampInt(raw.enterDelayMs, 200, 15000, DEFAULT_ENTER_DELAY_MS),
    pollIntervalMs: clampInt(raw.pollIntervalMs, 2000, 30000, DEFAULT_POLL_INTERVAL_MS),
    keepProcesses: normalizeList(raw.keepProcesses, DEFAULT_KEEP_PROCESSES),
    extraGames: normalizeList(raw.extraGames, []),
    extraMedia: normalizeList(raw.extraMedia, []),
    boost: normalizeBoost(raw.boost),
  }
}

/** Convert a glob-like process pattern (`code*`) to a case-insensitive RegExp. */
function patternRegExp(pattern) {
  let cached = patternCache.get(pattern)
  if (cached !== undefined) return cached
  const source = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
  cached = new RegExp(`^${source}$`, 'i')
  if (patternCache.size > 1000) patternCache.clear()
  patternCache.set(pattern, cached)
  return cached
}

/** Whether a process stem matches any normalized glob in `patterns`. */
export function matchesAnyName(name, patterns) {
  const candidate = normalizeProcessName(name)
  if (!candidate) return false
  for (const pattern of patterns) {
    if (!pattern) continue
    if (candidate === pattern || patternRegExp(pattern).test(candidate)) return true
  }
  return false
}

/** Whether a path is inside the Windows directory supplied by the caller. */
export function isWindowsSystemPath(file, systemRoot) {
  if (!file || !systemRoot) return false
  const normalizedFile = String(file).replace(/\//g, '\\').toLowerCase()
  const normalizedRoot = String(systemRoot).replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
  return normalizedFile === normalizedRoot || normalizedFile.startsWith(`${normalizedRoot}\\`)
}

function trimText(value, max = 220) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function playbackStatus(session) {
  return String(session?.status ?? '').trim().toLowerCase()
}

function isPlaying(session) {
  return playbackStatus(session) === 'playing'
}

function compact(value) {
  return String(value ?? '').toLowerCase().replace(/\.exe$/i, '').replace(/[^a-z0-9]/g, '')
}

const MEDIA_APP_ALIASES = [
  { match: 'zunemusic', names: ['music.ui', 'zunemusic', 'music'] },
  { match: 'zunevideo', names: ['video.ui', 'zunevideo', 'video'] },
  { match: 'media.player', names: ['mediaplayer', 'wmplayer', 'music.ui'] },
]

/**
 * Whether a Windows media session's AppUserModelId belongs to a visible process.
 * Matching is deliberately generous on the app id but never infers playback from
 * a process name alone: status must report Playing.
 */
export function sessionMatchesProcess(session, processInfo) {
  const appId = String(session?.appId ?? '').trim().toLowerCase()
  if (!appId) return false
  const name = normalizeProcessName(processInfo?.name)
  if (!name) return false
  const compactName = compact(name)
  const rawAppId = appId.replace(/\.exe$/i, '')

  if (rawAppId === name || compact(rawAppId) === compactName) return true
  const appPart = compact(rawAppId.split('!').pop())
  if (appPart.length >= 4 && compactName.length >= 4
    && (appPart.includes(compactName) || compactName.includes(appPart))) return true

  const tokens = rawAppId.split(/[^a-z0-9]+/).filter(token => token.length >= 3)
  if (tokens.includes(name) || tokens.includes(compactName)) return true
  for (const alias of MEDIA_APP_ALIASES) {
    if (rawAppId.includes(alias.match) && alias.names.includes(name)) return true
  }
  try {
    const fileStem = normalizeProcessName(processInfo?.path)
    if (fileStem && fileStem !== name) {
      if (rawAppId === fileStem || rawAppId === compact(fileStem)) return true
    }
  } catch {
    // A missing path is normal for protected processes.
  }
  return false
}

const APP_LABELS = [
  [/spotify/i, 'Spotify'],
  [/msedge|microsoftedge/i, 'Microsoft Edge'],
  [/chrome/i, 'Google Chrome'],
  [/firefox/i, 'Firefox'],
  [/qqmusic/i, 'QQ 音乐'],
  [/cloudmusic|netease/i, '网易云音乐'],
  [/kugou/i, '酷狗音乐'],
  [/kwmusic|kuwo/i, '酷我音乐'],
  [/potplayer/i, 'PotPlayer'],
  [/vlc/i, 'VLC'],
  [/bilibili/i, '哔哩哔哩'],
  [/qqlive/i, '腾讯视频'],
  [/qyclient|iqiyi/i, '爱奇艺'],
  [/zunemusic|music\.ui/i, '媒体播放器'],
  [/zunevideo|video\.ui/i, '电影和电视'],
  [/wmplayer/i, 'Windows Media Player'],
  [/powershell/i, 'Windows PowerShell'],
]

/** A compact app label suitable for the Windows reminder dialog. */
export function friendlyMediaApp(appId) {
  const text = String(appId ?? '').trim()
  if (!text) return '媒体播放器'
  for (const [pattern, label] of APP_LABELS) {
    if (pattern.test(text)) return label
  }
  let short = text.replace(/\.exe$/i, '')
  const bang = short.lastIndexOf('!')
  if (bang >= 0) short = short.slice(bang + 1)
  const underscore = short.indexOf('_')
  if (underscore > 0) short = short.slice(0, underscore)
  return short || '媒体播放器'
}

/** A stable, content-addressed key for a playback item, used to avoid repeated dialogs. */
export function playbackKey(session) {
  return [session?.appId ?? '', session?.title ?? '', session?.artist ?? '']
    .map(value => String(value).trim().toLowerCase())
    .join('|')
    .slice(0, 400)
}

/**
 * Classify one immutable scan.
 *
 * @param scan - output from win-watch.ps1: `{ processes, media, errors, at }`.
 * @param settings - normalized settings from {@link normalizeSettings}.
 * @param context - `{ systemRoot, execPath }` used for extra system protection.
 * @returns decisions, playing sessions, summary and non-fatal warnings.
 */
export function classifyScan(scan, settings, context = {}) {
  const rows = Array.isArray(scan?.processes) ? scan.processes : []
  const sessions = Array.isArray(scan?.media) ? scan.media : []
  const rawErrors = Array.isArray(scan?.errors) ? scan.errors.map(String) : []
  const mediaKnown = !rawErrors.some(error => error.toLowerCase().startsWith('media:'))
  const processesKnown = !rawErrors.some(error => error.toLowerCase().startsWith('process:'))
  const warnings = rawErrors.map(error => {
    const lower = error.toLowerCase()
    const code = lower.startsWith('media:')
      ? 'media-scan'
      : lower.startsWith('process:') ? 'process-scan' : 'other-scan'
    return { code, message: trimText(error, 300) }
  })
  if (!processesKnown) {
    // Without a trustworthy process list there is nothing safe to act on.
    return {
      decisions: [],
      playing: [],
      summary: { visible: 0, close: 0, remind: 0, keep: 0, skip: 0 },
      warnings,
      mediaKnown,
      processesKnown,
    }
  }

  const execPath = String(context.execPath ?? '').toLowerCase()
  const systemRoot = context.systemRoot ?? ''
  const gamePatterns = [...DEFAULT_GAME_PROCESSES, ...settings.extraGames]
  const mediaPatterns = [...DEFAULT_MEDIA_PROCESSES, ...settings.extraMedia]
  const playingSessions = sessions.filter(isPlaying)
  const playing = playingSessions.map(session => {
    const appId = trimText(session.appId, 240)
    return {
      key: playbackKey(session),
      appId,
      app: friendlyMediaApp(appId),
      title: trimText(session.title, 180),
      artist: trimText(session.artist, 180),
      status: trimText(session.status, 24),
    }
  })

  const decisions = []
  const summary = { visible: 0, close: 0, remind: 0, keep: 0, skip: 0 }
  for (const row of rows) {
    const name = normalizeProcessName(row?.name)
    if (!name) continue
    const path = trimText(row.path, 600)
    const title = trimText(row.windowTitle, 160)
    const pathLower = path.replace(/\//g, '\\').toLowerCase()
    const matchesPlaying = playingSessions.some(session => sessionMatchesProcess(session, row))
    const isGame = matchesAnyName(name, gamePatterns)
      || GAME_PATH_HINTS.some(hint => pathLower.includes(hint))
    const isMedia = !isGame && matchesAnyName(name, mediaPatterns)
    const kind = isGame ? 'game' : isMedia ? 'media' : 'other'

    const windowsProtected = isWindowsSystemPath(path, systemRoot)
      || matchesAnyName(name, PROTECTED_PROCESS_NAMES)
    const deepSeekProtected = row.protected === true
      || (execPath !== '' && path.toLowerCase() === execPath)
      || name === 'deepseek harness'
    const protectedProcess = windowsProtected || deepSeekProtected
    const inKeepList = !protectedProcess && matchesAnyName(name, settings.keepProcesses)
    const reminderOn = settings.showReminders !== false
    const playingAction = reminderOn ? 'remind' : 'keep'
    const playingReason = reminderOn ? 'playing' : 'playing-muted'
    let action
    let reason

    if (protectedProcess) {
      action = 'keep'
      reason = windowsProtected ? 'protected-system' : 'protected-deepseek'
    } else if (inKeepList) {
      action = matchesPlaying ? playingAction : 'keep'
      reason = matchesPlaying ? playingReason : 'keep'
    } else if (isGame) {
      action = 'close'
      reason = 'game'
    } else if (isMedia) {
      if (matchesPlaying) {
        action = playingAction
        reason = reminderOn ? 'media-playing' : 'playing-muted'
      } else if (!mediaKnown) {
        action = 'skip'
        reason = 'media-unknown'
      } else {
        action = 'close'
        reason = 'media-idle'
      }
    } else if (matchesPlaying) {
      action = playingAction
      reason = reminderOn ? 'other-playing' : 'playing-muted'
    } else if (settings.closeOtherApps) {
      action = 'close'
      reason = 'other'
    } else {
      action = 'keep'
      reason = 'other-kept'
    }

    decisions.push({
      pid: Number(row.pid) || 0,
      name,
      originalName: trimText(row.name, 120),
      title,
      path,
      start: Number(row.start) || 0,
      kind,
      action,
      reason,
      playing: matchesPlaying,
    })
    summary.visible += 1
    summary[action] += 1
  }

  decisions.sort((left, right) => {
    const rank = { close: 0, remind: 1, skip: 2, keep: 3 }
    return (rank[left.action] ?? 9) - (rank[right.action] ?? 9)
      || left.name.localeCompare(right.name) || left.pid - right.pid
  })
  return { decisions, playing, summary, warnings, mediaKnown, processesKnown }
}
