/**
 * DeepSeek focus — Host half.
 *
 * Watches the lifecycle of live DeepSeek agents. While at least one agent is
 * running, a small Windows-only watcher classifies visible applications:
 * games close, idle music/video apps close, anything playing gets a native
 * reminder and stays open, and other non-keep apps close unless the user turns
 * that switch off. System processes and the whole DeepSeek process tree are
 * always protected.
 *
 * The browser half reads this state and saves preferences over the owner-only
 * exact Fetch route `/api/deepseek-focus`.
 */

import { execFile, spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DEFAULT_KEEP_PROCESSES,
  PROTECTED_PROCESS_NAMES,
  classifyScan,
  normalizeSettings,
} from './focus-core.js'

export const name = 'deepseek-focus'
export const inject = ['connection', 'agents']

const ROUTE_PATH = '/api/deepseek-focus'
const BUNDLE_DIR = path.dirname(fileURLToPath(import.meta.url))
const POWERSHELL = path.join(
  process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows',
  'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe',
)
const WATCH_SCRIPT = path.join(BUNDLE_DIR, 'win-watch.ps1')
const CLOSE_SCRIPT = path.join(BUNDLE_DIR, 'win-close.ps1')
const NOTIFY_SCRIPT = path.join(BUNDLE_DIR, 'win-notify.ps1')
const BOOST_SCRIPT = path.join(BUNDLE_DIR, 'win-boost.ps1')
const SUPPORTED = process.platform === 'win32' && existsSync(POWERSHELL)
const WINDOWS_ROOT = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows'
const BOOST_STATE_PATH = process.env.DEEPSEEK_FOCUS_BOOST_STATE
  || path.join(process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local'), 'DeepSeekFocus', 'boost-state.json')
const CLOSE_RETRY_COOLDOWN_MS = 20_000
const HISTORY_LIMIT = 60
const BRIDGE_KEY = Symbol.for('dsh-computer-focus/host-bridge')
const REMINDER_TITLE = 'DeepSeek 专注提醒'
const BOOST_LEVELS_SUPPORTED = SUPPORTED && existsSync(BOOST_SCRIPT)

function errorText(error) {
  if (error === null || error === undefined) return 'unknown error'
  if (typeof error === 'string') return error
  if (typeof error === 'object' && typeof error.message === 'string') return error.message
  return String(error)
}

function jsonResponse(value, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'cache-control': 'no-store' },
  })
}

function trimForHistory(value, limit = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit)
}

function runPowerShellFile(script, args, extraEnv, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const options = {
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, ...extraEnv },
    }
    execFile(
      POWERSHELL,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
      options,
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = String(stdout ?? '')
          error.stderr = String(stderr ?? '')
          reject(error)
          return
        }
        resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
      },
    )
  })
}

function parseJsonOutput(text) {
  const trimmed = String(text ?? '').trim()
  if (trimmed === '') throw new Error('empty PowerShell response')
  try {
    return JSON.parse(trimmed)
  } catch {
    const line = trimmed.split(/\r?\n/).find(candidate => candidate.trim().startsWith('{'))
    if (line !== undefined) return JSON.parse(line)
    throw new Error(`invalid PowerShell response: ${trimmed.slice(0, 200)}`)
  }
}

function buildReminderBody(items) {
  const lines = items.map(item => {
    const title = item.title || '正在播放'
    const artist = item.artist ? ` — ${item.artist}` : ''
    return `• ${item.app}：${title}${artist}`
  })
  return [
    'DeepSeek 正在专注工作，检测到以下媒体仍在播放：',
    '',
    ...lines,
    '',
    '为避免打断，正在播放的应用没有被关闭。',
    '请暂停或关闭播放后再继续。',
  ].join('\r\n')
}

function testReminderBody() {
  return [
    '这是一条测试提醒。',
    '',
    'DeepSeek 工作期间，如果检测到音乐或视频正在播放，会弹出这样的提醒，',
    '并保留正在播放的应用，不会把它关闭。',
  ].join('\r\n')
}

/**
 * Install the focus controller into this DSH profile.
 * @param ctx - plugin context provided by the Loader.
 * @param config - persisted plugin configuration row.
 */
export function apply(ctx, config) {
  const settings = normalizeSettings(config)
  const bridge = globalThis[BRIDGE_KEY] ?? { seen: false, disposedAt: 0 }
  // A config reload disposes and immediately applies a fresh instance; a
  // fresh install/uninstall in the same process should keep the first-run
  // "don't touch already running work" guarantee. A short window separates
  // those two cases without persisting anything.
  const warmReapply = bridge.seen === true
    && typeof bridge.disposedAt === 'number'
    && Date.now() - bridge.disposedAt <= 15_000
  bridge.seen = true
  bridge.disposedAt = 0
  globalThis[BRIDGE_KEY] = bridge

  let disposed = false
  let activeSince = null
  let sessionClosed = 0
  let pendingEnterTimer = undefined
  let pendingSince = null
  let deferredArmed = false
  let lastScan = null
  let lastPreview = null
  let previewBusy = false
  let historySeq = 0
  let history = []
  let lastReminder = null
  let reminderProcess = null
  let live = null
  const oneShotChildren = new Set()
  const busyAgents = new Set()

  const scanContext = { systemRoot: WINDOWS_ROOT, execPath: process.execPath }

  function phase() {
    if (!SUPPORTED) return 'unsupported'
    if (!settings.enabled) return 'disabled'
    if (live !== null) return 'active'
    if (pendingEnterTimer !== undefined) return 'pending'
    return 'idle'
  }

  function pushHistory(kind, nameValue = '', detail = '', extra = undefined) {
    history.unshift({
      id: ++historySeq,
      at: Date.now(),
      kind,
      name: trimForHistory(nameValue, 100),
      detail: trimForHistory(detail, 240),
      ...(extra === undefined ? {} : { extra }),
    })
    if (history.length > HISTORY_LIMIT) history.length = HISTORY_LIMIT
  }

  function logWarning(message) {
    try { ctx.logger?.warn?.(`deepseek-focus: ${message}`) } catch { /* logging is optional */ }
  }

  // -------------------------------------------------------------------------
  // 全力模式 (full-power boost)
  // -------------------------------------------------------------------------
  if (!bridge.boostChain || typeof bridge.boostChain.then !== 'function') bridge.boostChain = Promise.resolve()
  let awakeBlocked = false
  let boostSuppressed = false
  let boostReconciling = false
  let boostOps = 0
  let boostProbe = null

  function emptyBoostState() {
    return {
      phase: 'idle',
      active: false,
      since: null,
      ac: null,
      awake: null,
      counts: { priority: 0, eco: 0, demote: 0 },
      priorityClass: 'off',
      power: null,
      powerReason: '',
      effectivePower: null,
      energySaver: null,
      errors: [],
      lastError: '',
    }
  }
  let boostState = emptyBoostState()

  function queueBoost(task) {
    // Always read the shared bridge chain: a new plugin instance may have
    // queued work since this instance was created (config reload).
    const previous = bridge.boostChain && typeof bridge.boostChain.then === 'function'
      ? bridge.boostChain
      : Promise.resolve()
    const run = previous.then(task, task)
    bridge.boostChain = run.then(() => undefined, () => undefined)
    return run
  }

  function boostPayload(action) {
    return {
      action,
      level: settings.boost.level,
      hostPid: process.pid,
      hostExe: process.execPath,
      statePath: BOOST_STATE_PATH,
      windowsRoot: WINDOWS_ROOT,
      protectedNames: [...PROTECTED_PROCESS_NAMES],
      keepProcesses: [...settings.keepProcesses],
    }
  }

  async function runBoost(action, timeoutMs = 25_000) {
    boostOps += 1
    try {
      const payload = Buffer.from(JSON.stringify(boostPayload(action)), 'utf8').toString('base64')
      const { stdout, stderr } = await runPowerShellFile(
        BOOST_SCRIPT,
        ['-Action', action],
        { DEEPSEEK_FOCUS_BOOST_PAYLOAD: payload },
        timeoutMs,
      )
      let parsed
      try {
        parsed = parseJsonOutput(stdout)
      } catch (error) {
        throw new Error(`全力模式返回了无效结果：${errorText(error)}`)
      }
      if (parsed.ok !== true) throw new Error(parsed.error || stderr.trim() || '全力模式调用失败')
      return parsed
    } finally {
      boostOps -= 1
    }
  }

  function runBoostRestoreSync() {
    if (!BOOST_LEVELS_SUPPORTED) return false
    try {
      const payload = Buffer.from(JSON.stringify(boostPayload('restore')), 'utf8').toString('base64')
      const result = spawnSync(
        POWERSHELL,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', BOOST_SCRIPT, '-Action', 'restore'],
        { windowsHide: true, timeout: 12_000, env: { ...process.env, DEEPSEEK_FOCUS_BOOST_PAYLOAD: payload } },
      )
      return result.status === 0
    } catch {
      return false
    }
  }

  function applyBoostResult(result) {
    const counts = result.counts ?? {}
    boostState.phase = 'active'
    boostState.active = true
    boostState.since = typeof result.since === 'number' ? result.since : (boostState.since ?? Date.now())
    boostState.ac = typeof result.ac === 'boolean' ? result.ac : null
    boostState.awake = null
    boostState.counts = {
      priority: Math.max(0, Number(counts.priority) || 0),
      eco: Math.max(0, Number(counts.eco) || 0),
      demote: Math.max(0, Number(counts.demote) || 0),
    }
    boostState.priorityClass = typeof result.priorityClass === 'string' ? result.priorityClass : 'off'
    boostState.power = typeof result.power === 'string' ? result.power : null
    boostState.powerReason = typeof result.powerReason === 'string' ? result.powerReason : ''
    boostState.effectivePower = typeof result.effectivePower === 'string' ? result.effectivePower : null
    boostState.energySaver = result.energySaver === true || Number(result.energySaver) === 1
      ? true
      : result.energySaver === false || Number(result.energySaver) === 0 ? false : null
    boostState.errors = Array.isArray(result.errors) ? result.errors.map(String).slice(0, 20) : []
    boostState.lastError = boostState.errors[0] || ''
    boostProbe = {
      ac: boostState.ac,
      effectivePower: boostState.effectivePower,
      energySaver: boostState.energySaver,
    }
  }

  function boostHistoryDetail(result) {
    const bits = []
    const counts = result.counts ?? {}
    const level = settings.boost.level
    if (Number(counts.priority) > 0) bits.push(`提升 ${counts.priority} 个 DeepSeek 进程优先级`)
    if (Number(counts.eco) > 0) bits.push(`关闭 ${counts.eco} 个进程的 EcoQoS 节流`)
    if (level >= 2 && result.ac !== false) bits.push('防止空闲睡眠')
    if (result.power === 'applied') bits.push('电源模式切到最佳性能')
    else if (result.power === 'overridden') bits.push('电源模式被「始终使用节能」覆盖')
    else if (result.power === 'failed') bits.push('电源模式设置失败')
    if (Number(counts.demote) > 0) bits.push(`降级 ${counts.demote} 个其他可见应用`)
    if (Array.isArray(result.errors) && result.errors.length > 0) bits.push(`${result.errors.length} 项操作未成功`)
    return bits.join('，')
  }

  function startBoost() {
    if (disposed || !BOOST_LEVELS_SUPPORTED || settings.boost.level <= 0 || settings.dryRun || boostSuppressed) return
    if (settings.enabled !== true) return
    const level = settings.boost.level
    boostState.phase = 'applying'
    boostState.lastError = ''
    void queueBoost(async () => {
      try {
        if (disposed || live === null || boostSuppressed) return
        const result = await runBoost('apply')
        if (disposed || live === null || boostSuppressed) {
          try { await runBoost('restore') } catch { /* best effort */ }
          return
        }
        applyBoostResult(result)
        const detail = boostHistoryDetail(result)
        pushHistory('boost', String(level), detail)
        if (result.power === 'overridden') {
          pushHistory('boost-note', '', '电源模式被「始终使用节能」覆盖：到 设置 → 系统 → 电源和电池 → 节能 中关闭“始终使用节能”后才会生效。')
        }
        if (boostState.errors.length > 0) logWarning(`boost partial: ${boostState.errors.join('; ')}`)
      } catch (error) {
        boostState.phase = 'error'
        boostState.active = false
        boostState.lastError = errorText(error)
        awakeBlocked = true
        refreshWatcherAwake()
        pushHistory('error', '', `全力模式启动失败：${boostState.lastError}`)
        logWarning(`boost apply failed: ${boostState.lastError}`)
      }
    })
  }

  function reconcileBoost() {
    if (disposed || live === null || settings.boost.level <= 0 || settings.dryRun || boostSuppressed) return
    if (!BOOST_LEVELS_SUPPORTED || !boostState.active || boostReconciling) return
    boostReconciling = true
    void queueBoost(async () => {
      try {
        if (disposed || live === null || boostSuppressed || !boostState.active) return
        const result = await runBoost('reconcile')
        if (disposed || live === null || boostSuppressed || !boostState.active) return
        applyBoostResult(result)
      } catch (error) {
        boostState.lastError = errorText(error)
        logWarning(`boost reconcile failed: ${boostState.lastError}`)
      }
    }).finally(() => { boostReconciling = false })
  }

  function restoreBoost() {
    if (!BOOST_LEVELS_SUPPORTED || settings.boost.level <= 0) return Promise.resolve()
    const pending = boostState.active
      || boostState.phase === 'applying'
      || boostState.phase === 'restoring'
      || boostState.phase === 'error'
    if (!pending) return Promise.resolve()
    boostState.phase = 'restoring'
    return queueBoost(async () => {
      try {
        const result = await runBoost('restore')
        const errors = Array.isArray(result.errors) ? result.errors.map(String).slice(0, 20) : []
        boostState = emptyBoostState()
        if (errors.length > 0) {
          boostState.phase = 'error'
          boostState.errors = errors
          boostState.lastError = errors[0]
          pushHistory('error', '', `全力模式恢复未完全成功：${errors[0]}`)
          logWarning(`boost restore incomplete: ${errors[0]}`)
        }
      } catch (error) {
        boostState.phase = 'error'
        boostState.active = false
        boostState.lastError = errorText(error)
        pushHistory('error', '', `全力模式恢复失败：${boostState.lastError}`)
        logWarning(`boost restore failed: ${boostState.lastError}`)
      }
    })
  }

  function recoverBoost() {
    if (!BOOST_LEVELS_SUPPORTED) return
    try {
      if (!existsSync(BOOST_STATE_PATH)) return
      const parsed = JSON.parse(readFileSync(BOOST_STATE_PATH, 'utf8'))
      if (parsed && parsed.phase === 'active') {
        void queueBoost(async () => {
          try {
            const result = await runBoost('restore')
            if (result.restored === true) pushHistory('boost-recovered', '', '已恢复上一次中断的全力模式设置')
          } catch (error) {
            logWarning(`boost recovery failed: ${errorText(error)}`)
          }
        })
      }
    } catch (error) {
      logWarning(`boost state unreadable: ${errorText(error)}`)
    }
  }

  function probeBoost() {
    if (!BOOST_LEVELS_SUPPORTED) return
    void queueBoost(async () => {
      try {
        const result = await runBoost('probe')
        boostProbe = {
          ac: result.ac === true,
          effectivePower: typeof result.effectivePower === 'string' ? result.effectivePower : null,
          energySaver: result.energySaver === true || Number(result.energySaver) === 1
            ? true
            : result.energySaver === false || Number(result.energySaver) === 0 ? false : null,
        }
      } catch (error) {
        logWarning(`boost probe failed: ${errorText(error)}`)
      }
    })
  }

  function publicBoost() {
    return {
      level: settings.boost.level,
      supported: BOOST_LEVELS_SUPPORTED,
      phase: boostState.phase,
      active: boostState.active,
      since: boostState.since,
      ac: boostState.ac,
      awake: boostState.awake,
      counts: { ...boostState.counts },
      priorityClass: boostState.priorityClass,
      power: boostState.power,
      powerReason: boostState.powerReason,
      effectivePower: boostState.effectivePower,
      energySaver: boostState.energySaver,
      errors: [...boostState.errors],
      lastError: boostState.lastError,
      suppressed: boostSuppressed,
      probe: boostProbe === null ? null : { ...boostProbe },
    }
  }

  function publicDecision(decision) {
    return {
      pid: decision.pid,
      name: decision.name,
      originalName: decision.originalName,
      title: decision.title,
      kind: decision.kind,
      action: decision.action,
      reason: decision.reason,
      playing: decision.playing,
      start: decision.start,
      ...(decision.outcome === undefined ? {} : { outcome: decision.outcome }),
    }
  }

  function publicScan(scan) {
    if (scan === null || scan === undefined) return null
    if (scan.error !== undefined && scan.decisions === undefined) {
      return { at: scan.at ?? Date.now(), error: String(scan.error) }
    }
    return {
      at: scan.at,
      durationMs: scan.durationMs,
      mode: scan.mode,
      decisions: Array.isArray(scan.decisions) ? scan.decisions.map(publicDecision) : [],
      playing: Array.isArray(scan.playing) ? scan.playing : [],
      summary: scan.summary ?? { visible: 0, close: 0, remind: 0, keep: 0, skip: 0 },
      warnings: Array.isArray(scan.warnings) ? scan.warnings : [],
      mediaKnown: scan.mediaKnown !== false,
      processesKnown: scan.processesKnown !== false,
    }
  }

  function snapshot() {
    return {
      v: 1,
      platform: process.platform,
      supported: SUPPORTED,
      enabled: settings.enabled,
      phase: phase(),
      busyAgents: busyAgents.size,
      activeSince,
      pendingSince,
      deferredArmed,
      sessionClosed,
      settings: {
        ...settings,
        keepProcesses: [...settings.keepProcesses],
        extraGames: [...settings.extraGames],
        extraMedia: [...settings.extraMedia],
        boost: { ...settings.boost },
      },
      boost: publicBoost(),
      defaults: { keepProcesses: [...DEFAULT_KEEP_PROCESSES] },
      lastScan: publicScan(lastScan),
      lastPreview: publicScan(lastPreview),
      previewBusy,
      history: history.map(item => ({ ...item })),
      lastReminder: lastReminder === null ? null : { ...lastReminder, apps: [...lastReminder.apps] },
      diagnostics: {
        watcherActive: live !== null,
        scanCount: live === null ? 0 : live.scanCount,
        lastError: live === null ? '' : live.lastError,
      },
    }
  }

  function stopReminderProcess() {
    const child = reminderProcess
    reminderProcess = null
    if (child !== null && child.exitCode === null && child.signalCode === null) {
      try { child.kill() } catch { /* already gone */ }
    }
  }

  function showNativeReminder(body) {
    if (!SUPPORTED) return
    stopReminderProcess()
    const env = {
      ...process.env,
      DEEPSEEK_FOCUS_NOTIFY_TITLE_BASE64: Buffer.from(REMINDER_TITLE, 'utf8').toString('base64'),
      DEEPSEEK_FOCUS_NOTIFY_BODY_BASE64: Buffer.from(body, 'utf8').toString('base64'),
    }
    let child
    try {
      child = spawn(
        POWERSHELL,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', NOTIFY_SCRIPT],
        { windowsHide: true, stdio: 'ignore', env },
      )
    } catch (error) {
      pushHistory('error', '', `无法创建提醒窗口：${errorText(error)}`)
      logWarning(`cannot spawn reminder: ${errorText(error)}`)
      return
    }
    reminderProcess = child
    child.on('error', (error) => {
      if (reminderProcess === child) reminderProcess = null
      pushHistory('error', '', `提醒窗口失败：${errorText(error)}`)
      logWarning(`reminder failed: ${errorText(error)}`)
    })
    child.on('close', (code, signal) => {
      if (reminderProcess === child) reminderProcess = null
      if (code !== 0 && signal === null) {
        pushHistory('error', '', `提醒窗口异常退出（代码 ${code}）`)
      }
    })
  }

  function showPlaybackReminder(items) {
    if (!settings.showReminders) return
    showNativeReminder(buildReminderBody(items))
    lastReminder = {
      at: Date.now(),
      count: items.length,
      apps: items.map(item => item.app),
    }
  }

  function addPlayingEvents(session, plan) {
    // With reminders off, playing apps stay in the keep/remind decision as
    // "keep — playing-muted" and no reminder history or popup is produced.
    if (settings.showReminders !== true) return
    const fresh = []
    for (const item of plan.playing) {
      if (item.key === '' || session.reminded.has(item.key)) continue
      session.reminded.add(item.key)
      fresh.push(item)
    }
    if (fresh.length === 0) return
    const label = fresh.map(item => item.app).join('、')
    const detail = fresh.map(item => [item.title, item.artist].filter(Boolean).join(' — ')).filter(Boolean).join('；')
    if (settings.dryRun) {
      pushHistory('would-remind', label, detail)
    } else {
      pushHistory('remind', label, detail)
      if (settings.showReminders) showPlaybackReminder(fresh)
    }
  }

  async function closeDecisions(session, plan, record) {
    const now = Date.now()
    if (settings.dryRun) {
      for (const decision of plan.decisions) {
        if (decision.action !== 'close') continue
        const key = `${decision.pid}:${decision.name}`
        decision.outcome = { dryRun: true }
        if (session.dryLogged.has(key)) continue
        session.dryLogged.add(key)
        pushHistory('would-close', decision.originalName || decision.name, '', decision.kind)
      }
      return
    }

    const targets = []
    const candidatePids = new Set()
    for (const decision of plan.decisions) {
      if (decision.action !== 'close') continue
      candidatePids.add(decision.pid)
      if (targets.some(target => target.decision.pid === decision.pid)) continue
      if (session.uncloseable.has(decision.pid)) continue
      const lastAttempt = session.closeCooldown.get(decision.pid) ?? 0
      if (now - lastAttempt < CLOSE_RETRY_COOLDOWN_MS) continue
      targets.push({ pid: decision.pid, name: decision.originalName || decision.name, decision })
    }
    for (const pid of [...session.closeCooldown.keys()]) {
      if (!candidatePids.has(pid)) session.closeCooldown.delete(pid)
    }
    for (const pid of [...session.uncloseable]) {
      if (!candidatePids.has(pid)) session.uncloseable.delete(pid)
    }
    if (targets.length === 0) return

    for (const target of targets) session.closeCooldown.set(target.pid, now)

    let results = []
    let fatalError = ''
    try {
      const payload = JSON.stringify({
        targets: targets.map(target => ({ pid: target.pid, name: target.name, start: target.decision.start || 0 })),
        force: settings.forceClose === true,
        graceMs: 1200,
      })
      const { stdout, stderr } = await runPowerShellFile(
        CLOSE_SCRIPT,
        [],
        { DEEPSEEK_FOCUS_CLOSE_JSON_BASE64: Buffer.from(payload, 'utf8').toString('base64') },
        15_000,
      )
      const parsed = parseJsonOutput(stdout)
      if (parsed.ok !== true) throw new Error(parsed.error || String(stderr || 'close failed'))
      results = Array.isArray(parsed.results) ? parsed.results : []
    } catch (error) {
      fatalError = errorText(error)
    }

    for (const target of targets) {
      const decision = target.decision
      if (disposed || live !== session) return
      if (fatalError !== '') {
        decision.outcome = { error: fatalError }
        pushHistory('close-failed', target.name, fatalError, decision.kind)
        continue
      }
      const result = results.find(candidate => Number(candidate.pid) === target.pid)
      if (result === undefined) {
        decision.outcome = { error: 'no-result' }
        pushHistory('close-failed', target.name, '关闭操作没有返回结果', decision.kind)
        continue
      }
      decision.outcome = {
        requested: result.requested === true,
        alreadyExited: result.alreadyExited === true,
        exited: result.exited === true,
        forced: result.forced === true,
        ...(result.error ? { error: String(result.error) } : {}),
      }
      if (result.exited === true) {
        if (result.alreadyExited !== true) sessionClosed += 1
        pushHistory('closed', target.name, result.forced === true ? 'forced' : '', decision.kind)
      } else if (result.error) {
        // Access denied on an elevated/UWP helper is a real outcome, not a
        // reason to ask the same process again every few seconds.
        session.uncloseable.add(target.pid)
        pushHistory('close-failed', target.name, String(result.error), decision.kind)
      } else if (result.requested === true) {
        pushHistory('close-requested', target.name, '', decision.kind)
      } else {
        pushHistory('close-failed', target.name, String(result.error || '关闭请求未被接受'), decision.kind)
      }
    }
    if (!disposed && live === session) record.completedAt = Date.now()
  }

  async function processScan(session, scan) {
    if (disposed || live !== session || !settings.enabled) return
    if (scan === null || typeof scan !== 'object' || scan.ok !== true) {
      const message = scan && scan.error ? String(scan.error) : '扫描返回了无效结果'
      session.lastError = message
      if (!session.seenWarnings.has(message)) {
        session.seenWarnings.add(message)
        pushHistory('error', '', message)
      }
      return
    }
    session.scanCount += 1
    if (typeof scan.ac === 'boolean') boostState.ac = scan.ac
    if (typeof scan.awake === 'boolean') boostState.awake = scan.awake
    const plan = classifyScan(scan, settings, scanContext)
    const record = {
      at: Date.now(),
      durationMs: Number(scan.durationMs) || 0,
      mode: settings.dryRun ? 'dry-run' : 'live',
      decisions: plan.decisions,
      playing: plan.playing,
      summary: plan.summary,
      warnings: plan.warnings,
      mediaKnown: plan.mediaKnown,
      processesKnown: plan.processesKnown,
    }
    lastScan = record

    for (const warning of plan.warnings) {
      const key = `${warning.code}:${warning.message}`
      if (session.seenWarnings.has(key)) continue
      session.seenWarnings.add(key)
      pushHistory('error', '', warning.message)
      logWarning(warning.message)
    }
    session.lastError = plan.warnings.length > 0 ? plan.warnings[0].message : ''
    addPlayingEvents(session, plan)
    await closeDecisions(session, plan, record)
    reconcileBoost()
  }

  function queueScan(session, scan) {
    session.chain = session.chain
      .then(() => processScan(session, scan))
      .catch((error) => {
        if (disposed || live !== session) return
        session.lastError = errorText(error)
        pushHistory('error', '', `处理扫描结果失败：${session.lastError}`)
        logWarning(`scan processing failed: ${session.lastError}`)
      })
  }

  function stopWatcher() {
    const session = live
    live = null
    if (session === null) return
    session.stopping = true
    try { session.child.kill() } catch { /* already gone */ }
  }

  function refreshWatcherAwake() {
    if (disposed || live === null) return
    const previousActiveSince = activeSince
    stopWatcher()
    startWatcher()
    if (previousActiveSince !== null) activeSince = previousActiveSince
  }

  function startWatcher() {
    stopWatcher()
    const child = spawn(
      POWERSHELL,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', WATCH_SCRIPT, '-IntervalMs', String(settings.pollIntervalMs)],
      {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          DEEPSEEK_FOCUS_HOST_PID: String(process.pid),
          DEEPSEEK_FOCUS_HOST_EXE: process.execPath,
          DEEPSEEK_FOCUS_AWAKE_MODE: (BOOST_LEVELS_SUPPORTED && !awakeBlocked && settings.boost.level >= 2 && !settings.dryRun) ? 'ac' : 'off',
        },
      },
    )
    const session = {
      child,
      token: Symbol('focus-watch'),
      stdoutBuffer: '',
      stderr: '',
      chain: Promise.resolve(),
      reminded: new Set(),
      closeCooldown: new Map(),
      uncloseable: new Set(),
      dryLogged: new Set(),
      seenWarnings: new Set(),
      scanCount: 0,
      lastError: '',
      stopping: false,
    }
    live = session
    activeSince = Date.now()

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      if (live !== session) return
      session.stdoutBuffer += chunk
      const lines = session.stdoutBuffer.split(/\r?\n/)
      session.stdoutBuffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line.trim() === '') continue
        let scan
        try {
          scan = JSON.parse(line)
        } catch (error) {
          session.lastError = `无法解析扫描输出：${errorText(error)}`
          pushHistory('error', '', session.lastError)
          continue
        }
        queueScan(session, scan)
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      session.stderr = (session.stderr + chunk).slice(-1200)
    })
    child.on('error', (error) => {
      if (live !== session) return
      session.lastError = errorText(error)
      pushHistory('error', '', `专注扫描进程启动失败：${session.lastError}`)
      if (activeSince !== null) {
        activeSince = null
        stopWatcher()
        void restoreBoost()
      }
    })
    child.on('exit', (code, signal) => {
      if (live !== session) return
      live = null
      activeSince = null
      if (!disposed && !session.stopping) {
        const detail = session.stderr.trim() || `退出代码 ${code ?? '无'}${signal ? `，信号 ${signal}` : ''}`
        pushHistory('error', '', `专注扫描意外停止：${trimForHistory(detail, 200)}`)
        logWarning(`watcher exited unexpectedly: ${detail}`)
        void restoreBoost()
      }
    })
  }

  function enterFocus() {
    if (disposed || !SUPPORTED || !settings.enabled || busyAgents.size === 0 || live !== null) return
    lastScan = null
    lastPreview = null
    sessionClosed = 0
    boostSuppressed = false
    awakeBlocked = false
    startWatcher()
    pushHistory('started', '', settings.dryRun ? 'dry-run' : 'live')
    startBoost()
  }

  function exitFocus(reason) {
    if (pendingEnterTimer !== undefined) {
      clearTimeout(pendingEnterTimer)
      pendingEnterTimer = undefined
      pendingSince = null
    }
    void restoreBoost()
    if (live === null) {
      if (activeSince !== null) {
        activeSince = null
        pushHistory('ended', '', reason || 'idle')
      }
      return
    }
    stopWatcher()
    stopReminderProcess()
    activeSince = null
    pushHistory('ended', '', reason || 'idle')
  }

  function scheduleEnter() {
    if (disposed || !SUPPORTED || !settings.enabled) return
    if (live !== null || pendingEnterTimer !== undefined || busyAgents.size === 0) return
    pendingSince = Date.now()
    pendingEnterTimer = setTimeout(() => {
      pendingEnterTimer = undefined
      pendingSince = null
      enterFocus()
    }, settings.enterDelayMs)
  }

  function onAgentRunning(agent) {
    if (agent === null || typeof agent !== 'object') return
    const id = agent.id ?? agent.session?.id
    if (id === undefined) return
    const wasEmpty = busyAgents.size === 0
    busyAgents.add(id)
    deferredArmed = false
    if (wasEmpty) scheduleEnter()
  }

  function removeAgent(agent) {
    const id = agent?.id ?? agent?.session?.id
    if (id !== undefined) busyAgents.delete(id)
    if (busyAgents.size === 0) {
      deferredArmed = false
      exitFocus('idle')
    }
  }

  function scanOnce() {
    return new Promise((resolve, reject) => {
      let settled = false
      let stdoutBuffer = ''
      let stderr = ''
      const child = spawn(
        POWERSHELL,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', WATCH_SCRIPT, '-Once', '1', '-IntervalMs', String(settings.pollIntervalMs)],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            ...process.env,
            DEEPSEEK_FOCUS_HOST_PID: String(process.pid),
            DEEPSEEK_FOCUS_HOST_EXE: process.execPath,
          },
        },
      )
      oneShotChildren.add(child)
      const finish = (callback, value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        callback(value)
      }
      const timer = setTimeout(() => {
        try { child.kill() } catch { /* already gone */ }
        finish(reject, new Error('扫描超时（15 秒）'))
      }, 15_000)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk) => {
        stdoutBuffer += chunk
        const newline = stdoutBuffer.indexOf('\n')
        if (newline < 0) return
        const line = stdoutBuffer.slice(0, newline).trim()
        if (line === '') return
        try {
          finish(resolve, JSON.parse(line))
        } catch (error) {
          finish(reject, new Error(`无法解析扫描结果：${errorText(error)}`))
        }
      })
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (chunk) => { stderr += chunk })
      child.on('error', (error) => finish(reject, error))
      child.on('close', (code) => {
        oneShotChildren.delete(child)
        if (!settled) {
          finish(reject, new Error(stderr.trim() || `扫描进程退出（代码 ${code ?? '无'}）`))
        }
      })
    })
  }

  async function previewScan(candidateSettings = settings) {
    if (!SUPPORTED) throw new Error('当前系统不受支持：电脑专注仅支持 Windows')
    if (previewBusy) throw new Error('已有一次预演扫描在进行中')
    previewBusy = true
    try {
      const scan = await scanOnce()
      const plan = classifyScan(scan, candidateSettings, scanContext)
      lastPreview = {
        at: Date.now(),
        durationMs: Number(scan.durationMs) || 0,
        mode: 'preview',
        decisions: plan.decisions,
        playing: plan.playing,
        summary: plan.summary,
        warnings: plan.warnings,
        mediaKnown: plan.mediaKnown,
        processesKnown: plan.processesKnown,
      }
      return lastPreview
    } catch (error) {
      lastPreview = { at: Date.now(), error: errorText(error) }
      throw error
    } finally {
      previewBusy = false
    }
  }

  async function saveSettings(raw) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: '设置格式无效' }
    }
    const next = normalizeSettings(raw)
    const editor = ctx.get('configEditor')
    const entry = ctx.fiber?.entry
    if (editor === undefined || entry === undefined) {
      return { ok: false, error: '当前配置不支持保存：配置编辑器不可用' }
    }
    try {
      await editor.edit(entry, () => ({ ...next }))
      return { ok: true }
    } catch (error) {
      logWarning(`save failed: ${errorText(error)}`)
      return { ok: false, error: errorText(error) }
    }
  }

  async function handleRequest(request) {
    try {
      if (request.method === 'GET') return jsonResponse(snapshot())
      if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'method not allowed' }, 405)

      let body
      try { body = await request.json() } catch { return jsonResponse({ ok: false, error: '请求正文不是有效的 JSON' }, 400) }
      if (body === null || typeof body !== 'object' || typeof body.action !== 'string') {
        return jsonResponse({ ok: false, error: '缺少 action' }, 400)
      }

      switch (body.action) {
        case 'save': {
          const result = await saveSettings(body.settings)
          return jsonResponse(result, result.ok ? 200 : 400)
        }
        case 'preview': {
          if (!SUPPORTED) return jsonResponse({ ok: false, error: '当前系统不受支持：电脑专注仅支持 Windows' }, 400)
          try {
            const candidate = body.settings !== null && typeof body.settings === 'object' && !Array.isArray(body.settings)
              ? normalizeSettings(body.settings)
              : settings
            await previewScan(candidate)
            return jsonResponse({ ok: true, state: snapshot() })
          } catch (error) {
            return jsonResponse({ ok: false, error: errorText(error), state: snapshot() }, 502)
          }
        }
        case 'test-reminder': {
          if (!SUPPORTED) return jsonResponse({ ok: false, error: '当前系统不受支持：电脑专注仅支持 Windows' }, 400)
          showNativeReminder(testReminderBody())
          if (lastReminder === null) {
            lastReminder = { at: Date.now(), count: 0, apps: [] }
          }
          return jsonResponse({ ok: true })
        }
        case 'clear-history': {
          history = []
          lastReminder = null
          return jsonResponse({ ok: true, state: snapshot() })
        }
        case 'restore-boost': {
          boostSuppressed = true
          awakeBlocked = true
          refreshWatcherAwake()
          await restoreBoost()
          if (boostState.phase === 'error') {
            return jsonResponse({ ok: false, error: boostState.lastError || '恢复失败', state: snapshot() }, 500)
          }
          return jsonResponse({ ok: true, state: snapshot() })
        }
        default:
          return jsonResponse({ ok: false, error: `未知的 action：${body.action}` }, 400)
      }
    } catch (error) {
      logWarning(`request failed: ${errorText(error)}`)
      return jsonResponse({ ok: false, error: errorText(error) }, 500)
    }
  }

  // Seed the current lifecycle state. On the first activation in this process
  // (profile install / app startup) an already-running agent is deliberately
  // not acted on: nothing closes until the next work transition. A reload
  // after a settings save or HMR re-enters focus for still-running agents.
  ctx.on('agent/status', (payload) => {
    if (disposed) return
    if (payload?.status === 'running') onAgentRunning(payload.agent)
    else if (payload?.status === 'idle') removeAgent(payload.agent)
  })
  ctx.on('agent/disposed', (payload) => {
    if (disposed) return
    removeAgent(payload?.agent)
  })

  let runningAtApply = 0
  try {
    const agents = typeof ctx.agents?.list === 'function'
      ? ctx.agents.list()
      : (typeof ctx.get === 'function' ? ctx.get('agents')?.list?.() ?? [] : [])
    for (const agent of agents ?? []) {
      if (agent?.status === 'running') {
        const id = agent.id ?? agent.session?.id
        if (id !== undefined) busyAgents.add(id)
        runningAtApply += 1
      }
    }
  } catch (error) {
    logWarning(`cannot inspect running agents: ${errorText(error)}`)
  }
  if (runningAtApply > 0) {
    if (warmReapply) scheduleEnter()
    else deferredArmed = true
  }

  // Optional cleanup: the bridge only marks this process as having seen the
  // plugin; it holds no per-user data.
  ctx.effect(() => () => {
    disposed = true
    bridge.disposedAt = Date.now()
    if (pendingEnterTimer !== undefined) clearTimeout(pendingEnterTimer)
    pendingEnterTimer = undefined
    stopWatcher()
    stopReminderProcess()
    for (const child of oneShotChildren) {
      try { child.kill() } catch { /* already gone */ }
    }
    oneShotChildren.clear()
    activeSince = null
    if (boostOps === 0 && (boostState.active || boostState.phase === 'error')) {
      // Normal unload/quit: block briefly so a persistent power-mode change is
      // put back before the process disappears. If a boost operation is in
      // flight we fall back to the queued async restore (and startup recovery).
      runBoostRestoreSync()
      boostState = emptyBoostState()
    } else {
      void restoreBoost()
    }
  }, 'deepseek-focus: lifecycle')

  ctx.connection.fetch.register({
    path: ROUTE_PATH,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: handleRequest,
  })

  recoverBoost()
  probeBoost()
}
