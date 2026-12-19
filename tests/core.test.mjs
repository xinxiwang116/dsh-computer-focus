import assert from 'node:assert/strict'
import test from 'node:test'

import {
  BOOST_LEVEL_NAMES,
  DEFAULT_BOOST_LEVEL,
  DEFAULT_KEEP_PROCESSES,
  boostPlan,
  classifyScan,
  friendlyMediaApp,
  isWindowsSystemPath,
  matchesAnyName,
  normalizeBoost,
  normalizePattern,
  normalizeSettings,
  playbackKey,
  sessionMatchesProcess,
} from '../focus-core.js'

const context = { systemRoot: 'C:\\Windows', execPath: 'C:\\Apps\\DeepSeek Harness\\DeepSeek Harness.exe' }

test('safe defaults: preview mode, boost off, work apps kept', () => {
  const base = normalizeSettings({})
  assert.equal(base.enabled, true)
  assert.equal(base.dryRun, true, 'first run must be preview-only')
  assert.equal(base.closeOtherApps, true)
  assert.equal(base.forceClose, false)
  assert.equal(base.showReminders, true)
  assert.equal(base.enterDelayMs, 900)
  assert.equal(base.pollIntervalMs, 4000)
  assert.equal(base.boost.level, 0)
  assert.equal(DEFAULT_BOOST_LEVEL, 0)
  assert.equal(base.keepProcesses.length, DEFAULT_KEEP_PROCESSES.length)
  assert.equal(base.extraGames.length, 0)
  assert.equal(base.extraMedia.length, 0)

  // Explicit user choices still win.
  assert.equal(normalizeSettings({ dryRun: false }).dryRun, false)
  assert.equal(normalizeSettings({ boost: { level: 2 } }).boost.level, 2)

  // Communication and meeting apps are protected out of the box.
  for (const name of ['wechat', 'weixin', 'qq', 'feishu', 'lark', 'dingtalk', 'wxwork', 'slack', 'discord', 'teams', 'zoom']) {
    assert.ok(matchesAnyName(name, base.keepProcesses), `${name} should be in the default keep list`)
  }
})

test('input normalization and matching helpers', () => {
  assert.deepEqual(normalizeSettings({ enterDelayMs: 1, pollIntervalMs: 999999 }).enterDelayMs, 200)
  assert.deepEqual(normalizeSettings({ pollIntervalMs: 999999 }).pollIntervalMs, 30000)
  assert.equal(normalizePattern(' "C:\\Program Files\\App\\Thing.EXE" '), 'thing')
  assert.equal(normalizePattern('spotify.exe'), 'spotify')
  assert.deepEqual(normalizeSettings({ keepProcesses: [] }).keepProcesses, [])
  assert.equal(matchesAnyName('QQMusicHelper', ['qqmusic*']), true)
  assert.equal(matchesAnyName('code', ['code']), true)
  assert.equal(matchesAnyName('codex', ['code']), false)
  assert.equal(isWindowsSystemPath('C:\\Windows\\System32\\x.exe', 'C:\\WINDOWS'), true)
  assert.equal(isWindowsSystemPath('C:\\WindowsApps\\x.exe', 'C:\\Windows'), false)
  assert.equal(sessionMatchesProcess({ appId: 'Spotify.exe' }, { name: 'Spotify' }), true)
  assert.equal(sessionMatchesProcess({ appId: 'MSEdge' }, { name: 'msedge' }), true)
  assert.equal(sessionMatchesProcess({ appId: 'Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic' }, { name: 'Music.UI' }), true)
  assert.equal(sessionMatchesProcess({ appId: 'PotPlayerMini64.exe' }, { name: 'PotPlayerMini64' }), true)
  assert.equal(sessionMatchesProcess({ appId: 'VLC media player' }, { name: 'vlc' }), true)
  assert.equal(sessionMatchesProcess({ appId: 'Microsoft.ZuneVideo_8wekyb3d8bbwe!Microsoft.ZuneVideo' }, { name: 'Video.UI' }), true)
  assert.equal(sessionMatchesProcess({ appId: '' }, { name: 'vlc' }), false)
  assert.equal(friendlyMediaApp('MSEdge'), 'Microsoft Edge')
  assert.equal(friendlyMediaApp('Spotify.exe'), 'Spotify')
  assert.notEqual(playbackKey({ appId: 'a', title: 'one' }), playbackKey({ appId: 'a', title: 'two' }))
})

test('boost ladder and clamps', () => {
  assert.deepEqual(BOOST_LEVEL_NAMES, ['off', 'light', 'standard', 'strong', 'extreme'])
  assert.equal(normalizeBoost({}).level, 0)
  assert.equal(normalizeBoost({ level: 0 }).level, 0)
  assert.equal(normalizeBoost({ level: 4 }).level, 4)
  assert.equal(normalizeBoost({ level: 99 }).level, 4)
  assert.equal(normalizeBoost({ level: -3 }).level, 0)
  assert.equal(normalizeBoost({ level: 'wat' }).level, 0)
  assert.equal(normalizeBoost(null).level, 0)
  assert.equal(normalizeBoost({ level: 2.9 }).level, 2)
  const plan = level => boostPlan(level)
  assert.deepEqual(plan(0), { level: 0, name: 'off', en: false, priorityClass: 'off', eco: false, awake: false, power: false, demoteOthers: false })
  assert.deepEqual(plan(1), { level: 1, name: 'light', en: true, priorityClass: 'aboveNormal', eco: true, awake: false, power: false, demoteOthers: false })
  assert.deepEqual(plan(2), { level: 2, name: 'standard', en: true, priorityClass: 'aboveNormal', eco: true, awake: true, power: false, demoteOthers: false })
  assert.deepEqual(plan(3), { level: 3, name: 'strong', en: true, priorityClass: 'aboveNormal', eco: true, awake: true, power: true, demoteOthers: false })
  assert.deepEqual(plan(4), { level: 4, name: 'extreme', en: true, priorityClass: 'high', eco: true, awake: true, power: true, demoteOthers: true })
  assert.equal(plan(99).level, 4)
  assert.equal(plan(-1).level, 0)
})

const proc = (pid, name, extra = {}) => ({
  pid,
  name,
  path: `C:\\Users\\tester\\Apps\\${name}.exe`,
  windowTitle: `${name} window`,
  hasWindow: true,
  parentPid: 100,
  protected: false,
  start: 1700000000000 + pid,
  ...extra,
})

const scan = {
  at: Date.now(),
  durationMs: 250,
  errors: [],
  processes: [
    proc(1, 'steam', { path: 'D:\\Games\\Steam\\steam.exe' }),
    proc(2, 'LeagueClient', { path: 'C:\\Program Files\\Riot Games\\LeagueClient.exe' }),
    proc(3, 'cloudmusic', { path: 'C:\\Program Files\\NetEase\\CloudMusic\\cloudmusic.exe' }),
    proc(4, 'QQMusic', { path: 'C:\\Program Files\\Tencent\\QQMusic\\QQMusic.exe' }),
    proc(5, 'PotPlayerMini64', { path: 'C:\\Program Files\\DAUM\\PotPlayer\\PotPlayerMini64.exe' }),
    proc(6, 'chrome', { path: 'C:\\Program Files\\Google\\Chrome\\chrome.exe' }),
    proc(7, 'msedge', { path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\msedge.exe' }),
    proc(8, 'explorer', { path: 'C:\\Windows\\explorer.exe', protected: true }),
    proc(9, 'MysteryApp', { path: 'C:\\Users\\tester\\Downloads\\MysteryApp.exe' }),
    proc(10, 'DeepSeek Harness', { path: 'C:\\Apps\\DeepSeek Harness\\DeepSeek Harness.exe', protected: true }),
    proc(11, 'unknownGame', { path: 'D:\\SteamLibrary\\steamapps\\common\\My Game\\unknownGame.exe' }),
    proc(12, 'unknownMedia', { path: 'C:\\Users\\tester\\Apps\\unknownMedia.exe' }),
  ],
  media: [
    { appId: 'QQMusic.exe', status: 'Playing', title: 'Test Song', artist: 'Test Artist' },
    { appId: 'chrome', status: 'Playing', title: 'A Video', artist: '' },
    { appId: 'PotPlayerMini64.exe', status: 'Paused', title: 'Paused Clip', artist: '' },
    { appId: 'Microsoft.ZuneVideo_8wekyb3d8bbwe!Microsoft.ZuneVideo', status: 'Playing', title: 'A Movie', artist: '' },
  ],
}

test('classifies games, idle media, playing media and kept/protected apps', () => {
  const base = normalizeSettings({})
  const testSettings = normalizeSettings({ extraMedia: ['unknownMedia'], extraGames: [] })
  const plan = classifyScan(scan, testSettings, context)
  const by = name => plan.decisions.find(item => item.name.toLowerCase() === name.toLowerCase())
  assert.equal(by('steam').action, 'close')
  assert.equal(by('steam').kind, 'game')
  assert.equal(by('LeagueClient').action, 'close')
  assert.equal(by('cloudmusic').action, 'close')
  assert.equal(by('cloudmusic').kind, 'media')
  assert.equal(by('QQMusic').action, 'remind')
  assert.equal(by('QQMusic').kind, 'media')
  assert.equal(by('QQMusic').playing, true)
  assert.equal(by('PotPlayerMini64').action, 'close')
  assert.equal(by('chrome').action, 'remind')
  assert.equal(by('msedge').action, 'keep')
  assert.equal(by('explorer').action, 'keep')
  assert.equal(by('explorer').reason, 'protected-system')
  assert.equal(by('MysteryApp').action, 'close')
  assert.equal(by('DeepSeek Harness').action, 'keep')
  assert.equal(by('unknownGame').kind, 'game')
  assert.equal(by('unknownGame').action, 'close')
  assert.equal(by('unknownMedia').action, 'close')
  assert.equal(plan.playing.length, 3)
  assert.equal(plan.mediaKnown, true)
  assert.equal(plan.summary.close, 7)
  assert.equal(plan.summary.remind, 2)
  assert.equal(plan.summary.keep, 3)
  assert.equal(plan.summary.visible, 12)
  // Start times flow to the close path so win-close.ps1 can reject PID reuse.
  assert.equal(by('steam').start, 1700000000001)

  // A keep-listed game stays; playback in a kept app reminds rather than closing.
  const keepSettings = normalizeSettings({ keepProcesses: ['steam', 'QQMusic'], closeOtherApps: false })
  const plan2 = classifyScan(scan, keepSettings, context)
  const by2 = name => plan2.decisions.find(item => item.name.toLowerCase() === name.toLowerCase())
  assert.equal(by2('steam').action, 'keep')
  assert.equal(by2('QQMusic').action, 'remind')
  assert.equal(by2('MysteryApp').action, 'keep')
  assert.equal(by2('MysteryApp').reason, 'other-kept')

  // Without media access, an idle media app is skipped; a playing one is still protected/reminded.
  const noMedia = { ...scan, errors: ['media: unavailable'] }
  const plan3 = classifyScan(noMedia, base, context)
  assert.equal(plan3.mediaKnown, false)
  const by3 = name => plan3.decisions.find(item => item.name.toLowerCase() === name.toLowerCase())
  assert.equal(by3('cloudmusic').action, 'skip')
  assert.equal(by3('QQMusic').action, 'remind')
  assert.equal(plan3.warnings[0].code, 'media-scan')
  assert.equal(plan3.warnings[0].message, 'media: unavailable')

  // A failed process listing never closes anything.
  const noProcesses = { ...scan, processes: [], media: [], errors: ['process: unavailable'] }
  const plan4 = classifyScan(noProcesses, base, context)
  assert.equal(plan4.decisions.length, 0)
  assert.equal(plan4.processesKnown, false)
  assert.ok(plan4.warnings.length === 1)
  assert.equal(plan4.warnings[0].code, 'process-scan')

  // An unknown media app is treated as other unless a Playing Windows session matches it.
  const viaSession = classifyScan({
    ...scan,
    media: [{ appId: 'unknownMedia.exe', status: 'Playing', title: 'x', artist: '' }],
  }, base, context)
  assert.equal(viaSession.decisions.find(d => d.name === 'unknownmedia').action, 'remind')

  // With reminders turned off, playback still protects the app from closing.
  const quiet = normalizeSettings({ showReminders: false })
  const quietPlan = classifyScan(scan, quiet, context)
  const quietQQ = quietPlan.decisions.find(item => item.name === 'qqmusic')
  assert.equal(quietQQ.action, 'keep')
  assert.equal(quietQQ.reason, 'playing-muted')
  assert.equal(quietPlan.summary.remind, 0)
  assert.equal(quietPlan.summary.close, 7)

  // A protected row reports Windows protection separately from DeepSeek's tree.
  const dshOnly = classifyScan({
    ...scan,
    processes: [proc(30, 'dsh-cua-animator', { path: 'C:\\Apps\\DeepSeek Harness\\dsh-cua-animator.exe', protected: true })],
    media: [],
  }, base, context)
  assert.equal(dshOnly.decisions[0].reason, 'protected-deepseek')
})

test('partial media read errors fail closed for media apps', () => {
  // The watcher reports a per-session playback read error with a "media:" prefix.
  const partial = { ...scan, errors: ['media: playback status: access denied'] }
  const plan = classifyScan(partial, normalizeSettings({}), context)
  const by = name => plan.decisions.find(item => item.name === name.toLowerCase())
  assert.equal(plan.mediaKnown, false)
  assert.equal(by('cloudmusic').action, 'skip')
  assert.equal(by('PotPlayerMini64').action, 'skip')
  assert.equal(by('QQMusic').action, 'remind', 'a known Playing session is still respected')
  assert.equal(plan.warnings[0].code, 'media-scan')
  assert.equal(plan.warnings[0].message, 'media: playback status: access denied')
})

test('non-scan errors are surfaced without blocking the process list', () => {
  const plan = classifyScan({ ...scan, errors: ['awake: SetThreadExecutionState failed'] }, normalizeSettings({}), context)
  assert.equal(plan.processesKnown, true)
  assert.equal(plan.warnings[0].code, 'other-scan')
  assert.equal(plan.warnings[0].message, 'awake: SetThreadExecutionState failed')
})
