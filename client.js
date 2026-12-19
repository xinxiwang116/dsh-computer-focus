/**
 * DeepSeek focus — browser half.
 *
 * Adds a Settings > Computer focus page and a small composer-dock status pill
 * that appears only while a focus session is pending or active. State comes
 * from the owner-only exact Fetch route `/api/deepseek-focus`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-computer-focus',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const ROUTE = '/api/deepseek-focus'
    const NS = 'deepseek.focus'

    const EN = {
      'nav': 'Computer focus',
      'page.title': 'DeepSeek computer focus',
      'page.subtitle': 'When DeepSeek is working, clear the desktop down to what is actually needed.',
      'loading': 'Reading focus status…',
      'stateError': 'Could not read the plugin state: {error}',
      'retry': 'Retry',
      'phase.disabled': 'Off',
      'phase.unsupported': 'Windows only',
      'phase.idle': 'Standing by',
      'phase.pending': 'Starting focus…',
      'phase.active': 'Focusing',
      'phase.preview': 'Preview only',
      'desc.idle': 'Next time DeepSeek starts working, distracting apps will be handled automatically.',
      'desc.idleDry': 'Preview mode: the next time DeepSeek starts working it only scans and records — no apps are closed and no reminders appear. Turn off Preview mode and save to go live.',
      'desc.deferred': 'Standing by. This current turn is left untouched; the next time DeepSeek starts working, focus turns on.',
      'desc.pending': 'DeepSeek has started working. Focus starts in a moment.',
      'desc.active': 'DeepSeek is working. Games and idle media apps are handled; playing media only gets a reminder.',
      'desc.activeDry': 'DeepSeek is working in preview mode. The list below shows what would happen without closing anything or showing reminders.',
      'desc.disabled': 'Automatic focus is off. Turn it on below and save to enable it.',
      'desc.unsupported': 'Computer focus currently supports Windows only. No applications are touched on other systems.',
      'section.rules': 'Focus rules',
      'enabled.title': 'Automatic focus',
      'enabled.desc': 'Enter focus when DeepSeek starts working; leave it after all DeepSeek work has stopped.',
      'dry.title': 'Preview mode',
      'dry.desc': 'Scan and explain only: nothing is closed and no reminder pops up. Preview uses the settings currently in this form. Turn this off and save to apply the real cleanup.',
      'closeOther.title': 'Close other visible apps',
      'closeOther.desc': 'Also close other windowed apps outside the keep list, games, and media apps. Only processes with a visible window are considered.',
      'force.title': 'Force-quit apps that do not exit',
      'force.desc': 'If a window ignores the normal close request, end its process. Unsaved work may be lost. Off by default.',
      'remind.title': 'Popup reminder for playback',
      'remind.desc': 'Show a native Windows reminder when music or video is playing. Playing apps stay open; turning reminders off keeps them open without a popup.',
      'save': 'Save settings',
      'saving': 'Saving…',
      'save.saved': 'Saved and reloaded. Preview results and recent activity start fresh.',
      'save.failed': 'Save failed: {error}',
      'save.notEffective': 'The settings have not taken effect yet. Please try again.',
      'dirty': 'Unsaved changes',
      'settingsUnavailable': 'Saving is unavailable in this profile.',
      'section.boost': 'Full-power mode',
      'boost.desc': 'While DeepSeek is working, lend it more of the computer: scheduling priority, power and sleep. Everything is restored when focus ends. Higher levels do more.',
      'boost.level': 'Effort level',
      'boost.level.0': 'Off',
      'boost.level.1': 'Light',
      'boost.level.2': 'Standard',
      'boost.level.3': 'Strong',
      'boost.level.4': 'Extreme',
      'boost.desc.0': 'Off: no computer resources are adjusted.',
      'boost.desc.1': 'Light: raise the DeepSeek process tree to Above normal and turn off its EcoQoS power throttling. Only matters when CPU is contested.',
      'boost.desc.2': 'Standard: Light + keep Windows from idle-sleeping while on AC power.',
      'boost.desc.3': 'Strong: Standard + switch the AC power mode to Best performance (when the system allows it).',
      'boost.desc.4': 'Extreme: Strong + raise the DeepSeek tree to High and lower other visible apps to Below normal. Other programs may feel slower.',
      'boost.hint': 'Takes effect after Save settings. Everything is restored automatically when focus ends.',
      'boost.levelAria': 'Full-power effort level',
      'boost.state.active': 'Active — {level}',
      'boost.state.idle': 'Standby: the next focus session will apply this level.',
      'boost.state.applying': 'Applying full-power settings…',
      'boost.state.restoring': 'Restoring…',
      'boost.state.error': 'Full-power mode failed: {error}',
      'boost.state.suppressed': 'Restored for this session. It will apply again next time focus starts.',
      'boost.state.preview': 'Preview mode: no computer resources are changed.',
      'boost.unavailable': 'Full-power mode is not available in this build.',
      'boost.f.priority.aboveNormal': 'Raised {n} DeepSeek processes to Above normal',
      'boost.f.priority.high': 'Raised {n} DeepSeek processes to High',
      'boost.f.eco.ok': 'Turned off EcoQoS power throttling for {n} DeepSeek processes',
      'boost.f.awake.ac': 'Holding off idle sleep while on AC power',
      'boost.f.awake.off': 'On battery: idle-sleep hold is off',
      'boost.f.power.applied': 'AC power mode: Best performance',
      'boost.f.power.overridden': 'Power mode blocked by “Always use energy saver”',
      'boost.f.power.skipped': 'Power mode unchanged (AC power only)',
      'boost.f.power.failed': 'Could not change the power mode',
      'boost.f.demote.ok': 'Lowered {n} other visible apps to Below normal',
      'boost.partial': 'Some steps failed: {detail}',
      'boost.energySaver': 'Windows “Always use energy saver” is on, so Best performance is overridden. Turn it off in Settings → System → Power & battery → Energy saver to let level 3+ take effect.',
      'boost.restore': 'Restore now',
      'boost.restoring': 'Restoring…',
      'boost.restoreAria': 'Restore full-power changes now',
      'boost.restored': 'Restored this round’s full-power changes.',
      'boost.unsaved': 'Unsaved: saving will switch to {draft}. Currently active: {current}.',
      'history.boost': 'Full-power mode is active: {level}.',
      'history.boostDetail': 'Full-power mode is active: {level} — {detail}.',
      'section.desktop': 'Current desktop',
      'scan.preview': 'Preview scan',
      'scan.rescan': 'Scan again',
      'scan.scanning': 'Scanning…',
      'scan.empty': 'No scan yet. Run a preview scan to see how each visible app would be handled right now.',
      'scan.activeEmpty': 'DeepSeek is working; the first live scan is on its way.',
      'scan.at': 'Scan at {time}',
      'scan.mode.live': 'live',
      'scan.mode.dry-run': 'preview',
      'scan.mode.preview': 'preview',
      'scan.summary': 'Close {close} · Remind {remind} · Keep {keep} · Skip {skip}',
      'scan.warning': 'Some data could not be read, so only safe actions are taken. Details: {warning}',
      'scan.failed': 'Could not read the app list; no action was taken in this scan.',
      'col.app': 'Visible application',
      'col.action': 'Action',
      'kind.game': 'Game',
      'kind.media': 'Media',
      'kind.other': 'Other',
      'action.close': 'Close',
      'action.remind': 'Remind',
      'action.keep': 'Keep',
      'action.skip': 'Skip',
      'reason.protected-system': 'Windows system protection',
      'reason.protected-deepseek': 'DeepSeek process tree protection',
      'reason.keep': 'In keep list',
      'reason.game': 'Game rule',
      'reason.media-idle': 'Not playing',
      'reason.media-playing': 'Playing',
      'reason.media-unknown': 'Playback state unavailable',
      'reason.other': 'Not in keep list',
      'reason.other-kept': 'Other-app cleanup is off',
      'reason.other-playing': 'Playing',
      'reason.playing': 'Playing in a kept app',
      'reason.playing-muted': 'Playing (reminder is off)',
      'outcome.exited': 'Closed',
      'outcome.close-requested': 'Close requested',
      'outcome.close-failed': 'Could not close',
      'outcome.dryRun': 'Would close',
      'keep.add': 'Add to keep',
      'keep.addAria': 'Add {name} to the keep list',
      'keep.added': 'Added to the draft — save to apply.',
      'list.none': 'No visible applications in this scan.',
      'section.history': 'Recent activity',
      'history.empty': 'No activity yet.',
      'history.clear': 'Clear',
      'history.started': 'Focus started.',
      'history.startedDry': 'Focus started in preview mode.',
      'history.ended': 'DeepSeek finished working; focus ended.',
      'history.wouldClose': 'Preview: would close {name}.',
      'history.closed': 'Closed {name}.',
      'history.forced': 'Force-closed {name}.',
      'history.closeRequested': 'Asked {name} to close; waiting for it to exit.',
      'history.closeFailedDetail': 'Could not close {name}: {detail}',
      'history.remindDetail': 'Playing: {name} — {detail}. Reminder shown.',
      'history.remind': 'Playing: {name}. Reminder shown.',
      'history.wouldRemindDetail': 'Preview: {name} is playing — {detail}. Would show a reminder.',
      'history.wouldRemind': 'Preview: {name} is playing. Would show a reminder.',
      'history.error': 'Error: {detail}',
      'advanced.title': 'Advanced settings',
      'advanced.keep.title': 'Keep list',
      'advanced.keep.desc': 'One process name per line, without .exe; * and ? wildcards work. Kept apps are never closed by the other-app rule. “Add to keep” fills this draft; press Save settings to apply it.',
      'advanced.games.title': 'Extra game processes',
      'advanced.games.desc': 'Process names to treat as games. One per line; wildcards allowed.',
      'advanced.media.title': 'Extra music/video processes',
      'advanced.media.desc': 'Process names to check for playback. One per line; wildcards allowed. If not playing, they are closed.',
      'advanced.delay.title': 'Delay before focus (ms)',
      'advanced.delay.desc': 'How long DeepSeek must be working before focus starts. 200–15000 ms.',
      'advanced.interval.title': 'Scan interval (ms)',
      'advanced.interval.desc': 'How often to look for newly opened apps while focused. 2000–30000 ms.',
      'advanced.restore': 'Restore default keep list',
      'advanced.safety': 'Safety: Windows system processes and the entire DeepSeek process tree are always protected. Cleanup only targets processes with a visible window; background services, tray apps and other users’ processes are never closed. A playing system media session still triggers a reminder even when its player has no visible window. Normal close (WM_CLOSE) is used before force-quit. Playback state comes from Windows media sessions; a player that does not publish one may look idle.',
      'advanced.test': 'Test reminder',
      'advanced.testing': 'Opening reminder…',
      'advanced.tested': 'Asked Windows to open the test reminder. If no window appears, check the desktop or notification prompts.',
      'advanced.testFailed': 'Could not open the reminder: {error}',
      'dock.pending': 'DeepSeek focus · starting',
      'dock.active': 'DeepSeek focus · {close} closed · {playing} playing',
      'dock.activeNoPlaying': 'DeepSeek focus · {close} closed',
      'dock.dry': 'DeepSeek focus preview · would close {close}',
      'dock.dryPlaying': 'DeepSeek focus preview · would close {close} · {playing} playing',
      'time.unknown': 'unknown time',
      'stateUnsupported': 'This platform is not supported.',
    }

    const ZH = {
      'nav': '电脑专注',
      'page.title': 'DeepSeek 电脑专注',
      'page.subtitle': 'DeepSeek 工作时自动收敛桌面，只留下真正需要的部分。',
      'loading': '正在读取专注状态…',
      'stateError': '无法读取插件状态：{error}',
      'retry': '重试',
      'phase.disabled': '未启用',
      'phase.unsupported': '仅支持 Windows',
      'phase.idle': '待命',
      'phase.pending': '准备进入专注…',
      'phase.active': '专注中',
      'phase.preview': '仅预演',
      'desc.idle': '下一次 DeepSeek 开始工作时，会自动处理干扰应用。',
      'desc.idleDry': '当前是预演模式：下一次 DeepSeek 开始工作时只扫描并记录，不关闭应用也不弹提醒。关闭“预演模式”并保存后才会正式生效。',
      'desc.deferred': '已待命。当前对话不会被打断；下一次 DeepSeek 开始工作时生效。',
      'desc.pending': 'DeepSeek 开始工作了，稍后进入专注。',
      'desc.active': 'DeepSeek 正在工作。游戏和未播放的媒体已处理，正在播放的媒体只弹窗提醒、不关闭。',
      'desc.activeDry': 'DeepSeek 正在工作，当前是预演模式：只扫描并说明将会发生什么，不关闭应用、不弹提醒。',
      'desc.disabled': '自动专注已关闭。打开下方开关并保存即可启用。',
      'desc.unsupported': '电脑专注目前仅支持 Windows，其他系统不会关闭任何应用。',
      'section.rules': '专注规则',
      'enabled.title': '自动专注',
      'enabled.desc': 'DeepSeek 开始工作时自动进入专注；全部工作结束后退出。',
      'dry.title': '预演模式',
      'dry.desc': '只扫描和说明，不关闭应用也不弹提醒。预演会使用当前表单里的设置；关闭本开关并保存后才会真正清理。',
      'closeOther.title': '关闭其他可见应用',
      'closeOther.desc': '除保留名单、游戏、音乐和视频应用外，其他有可见窗口的应用也关闭；不处理后台服务和无窗口进程。',
      'force.title': '强制结束未退出的应用',
      'force.desc': '正常关闭后仍不退出时强制结束进程，可能丢失未保存内容。默认关闭。',
      'remind.title': '播放时弹窗提醒',
      'remind.desc': '检测到音乐或视频正在播放时，弹出 Windows 原生提醒；正在播放的应用仍会保留。关闭后不再弹窗，也不会关闭正在播放的应用。',
      'save': '保存设置',
      'saving': '正在保存…',
      'save.saved': '已保存并重新载入；预演结果和最近动作已重新开始。',
      'save.failed': '保存失败：{error}',
      'save.notEffective': '设置尚未生效，请重试。',
      'dirty': '有未保存的更改',
      'settingsUnavailable': '当前配置不支持保存。',
      'section.boost': '全力模式',
      'boost.desc': 'DeepSeek 工作时，让它多借一点电脑的力气：调度优先级、电源与睡眠；退出专注后全部恢复原样。档位越高，动作越多。',
      'boost.level': '出力程度',
      'boost.level.0': '关闭',
      'boost.level.1': '轻',
      'boost.level.2': '标准',
      'boost.level.3': '强',
      'boost.level.4': '极限',
      'boost.desc.0': '关闭：不调整任何电脑资源。',
      'boost.desc.1': '轻：把 DeepSeek 进程树提到“高于正常”，并关闭它的 EcoQoS 电源节流；只在抢 CPU 时有感。',
      'boost.desc.2': '标准：轻档 + 接通电源时防止系统空闲睡眠。',
      'boost.desc.3': '强：标准档 + 接通电源时把电源模式切到“最佳性能”（需系统允许）。',
      'boost.desc.4': '极限：强档 + 把 DeepSeek 进程提到“高”优先级，并把其他可见应用降到“低于正常”。可能让别的程序变慢。',
      'boost.hint': '保存设置后生效；退出专注时自动恢复。',
      'boost.levelAria': '全力模式出力程度',
      'boost.state.active': '已生效 · {level}',
      'boost.state.idle': '待命：下次进入专注时生效。',
      'boost.state.applying': '正在应用全力模式…',
      'boost.state.restoring': '正在恢复…',
      'boost.state.error': '全力模式出错：{error}',
      'boost.state.suppressed': '本轮已手动恢复；下次进入专注时会重新启用。',
      'boost.state.preview': '当前是预演模式：不会真的调整电脑资源。',
      'boost.unavailable': '当前版本无法使用全力模式。',
      'boost.f.priority.aboveNormal': '已提升 {n} 个 DeepSeek 进程的 CPU 优先级（高于正常）',
      'boost.f.priority.high': '已提升 {n} 个 DeepSeek 进程的 CPU 优先级（高）',
      'boost.f.eco.ok': '已关闭 {n} 个 DeepSeek 进程的 EcoQoS 节流',
      'boost.f.awake.ac': '接通电源时防止系统空闲睡眠',
      'boost.f.awake.off': '当前用电池：未保持防睡眠',
      'boost.f.power.applied': '电源模式：最佳性能（接通电源）',
      'boost.f.power.overridden': '电源模式被“始终使用节能”覆盖',
      'boost.f.power.skipped': '接通电源时才会切换电源模式',
      'boost.f.power.failed': '电源模式设置失败',
      'boost.f.demote.ok': '已把 {n} 个其他可见应用降到低于正常',
      'boost.partial': '部分步骤未生效：{detail}',
      'boost.energySaver': 'Windows 正开着「始终使用节能」，会覆盖电源模式。到 设置 → 系统 → 电源和电池 → 节能 里关闭“始终使用节能”，第 3 档起的电源模式才会生效。',
      'boost.restore': '立即恢复',
      'boost.restoring': '正在恢复…',
      'boost.restoreAria': '立即恢复全力模式所做的更改',
      'boost.restored': '已恢复本轮全力模式更改。',
      'boost.unsaved': '未保存：保存后才会切到“{draft}”；当前生效：{current}。',
      'history.boost': '全力模式已开启：{level}。',
      'history.boostDetail': '全力模式已开启：{level} — {detail}。',
      'section.desktop': '当前桌面',
      'scan.preview': '预演扫描',
      'scan.rescan': '重新扫描',
      'scan.scanning': '正在扫描…',
      'scan.empty': '还没有扫描结果。点“预演扫描”查看现在会如何处理每个可见应用。',
      'scan.activeEmpty': 'DeepSeek 正在工作，首次扫描马上返回。',
      'scan.at': '扫描于 {time}',
      'scan.mode.live': '实时',
      'scan.mode.dry-run': '预演',
      'scan.mode.preview': '预演',
      'scan.summary': '关闭 {close} · 提醒 {remind} · 保留 {keep} · 跳过 {skip}',
      'scan.warning': '有些数据未能读取，只执行安全的操作。详情：{warning}',
      'scan.failed': '无法读取应用列表；这次扫描没有执行任何操作。',
      'col.app': '可见应用',
      'col.action': '处理',
      'kind.game': '游戏',
      'kind.media': '媒体',
      'kind.other': '其他',
      'action.close': '关闭',
      'action.remind': '提醒',
      'action.keep': '保留',
      'action.skip': '跳过',
      'reason.protected-system': 'Windows 系统保护',
      'reason.protected-deepseek': 'DeepSeek 进程树保护',
      'reason.keep': '在保留名单中',
      'reason.game': '命中游戏规则',
      'reason.media-idle': '未在播放',
      'reason.media-playing': '正在播放',
      'reason.media-unknown': '无法读取播放状态',
      'reason.other': '不在保留名单中',
      'reason.other-kept': '已关闭“其他应用”清理',
      'reason.other-playing': '正在播放',
      'reason.playing': '保留名单中的应用正在播放',
      'reason.playing-muted': '正在播放（提醒已关闭）',
      'outcome.exited': '已关闭',
      'outcome.close-requested': '已请求关闭',
      'outcome.close-failed': '未能关闭',
      'outcome.dryRun': '将关闭',
      'keep.add': '加入保留',
      'keep.addAria': '把 {name} 加入保留名单',
      'keep.added': '已加入草稿，请点“保存设置”生效。',
      'list.none': '这次扫描没有可见应用。',
      'section.history': '最近动作',
      'history.empty': '暂无记录。',
      'history.clear': '清空',
      'history.started': '进入专注。',
      'history.startedDry': '进入预演专注。',
      'history.ended': 'DeepSeek 已结束工作，退出专注。',
      'history.wouldClose': '预演：将关闭 {name}。',
      'history.closed': '已关闭 {name}。',
      'history.forced': '已强制关闭 {name}。',
      'history.closeRequested': '已请求关闭 {name}，正在等待它退出。',
      'history.closeFailedDetail': '未能关闭 {name}：{detail}',
      'history.remindDetail': '正在播放 {name} — {detail}，已弹窗提醒。',
      'history.remind': '正在播放 {name}，已弹窗提醒。',
      'history.wouldRemindDetail': '预演：{name} 正在播放 — {detail}，将弹窗提醒。',
      'history.wouldRemind': '预演：{name} 正在播放，将弹窗提醒。',
      'history.error': '出错：{detail}',
      'advanced.title': '高级设置',
      'advanced.keep.title': '保留名单',
      'advanced.keep.desc': '每行一个进程名（不含 .exe），支持 * 和 ? 通配。名单里的应用不会被“关闭其他应用”清理；点列表行的“加入保留”会先填入草稿，再点“保存设置”生效。',
      'advanced.games.title': '额外游戏进程',
      'advanced.games.desc': '按游戏处理的进程名，每行一个，支持通配。',
      'advanced.media.title': '额外音乐 / 视频进程',
      'advanced.media.desc': '需要检查播放状态的进程名，每行一个，支持通配；未在播放时会关闭。',
      'advanced.delay.title': '进入专注前的等待（毫秒）',
      'advanced.delay.desc': 'DeepSeek 开始工作后等待多久进入专注，200–15000。',
      'advanced.interval.title': '扫描间隔（毫秒）',
      'advanced.interval.desc': '专注期间多久检查一次新打开的应用，2000–30000。',
      'advanced.restore': '恢复默认保留名单',
      'advanced.safety': '安全说明：Windows 系统进程和整个 DeepSeek 进程树始终受保护；清理只针对有可见窗口的进程，不关闭后台服务、托盘应用和其他用户的进程。若系统媒体会话报告正在播放，即使播放器没有可见窗口也会提醒。先使用正常关闭（WM_CLOSE），只有打开“强制结束”才会强制退出。播放状态来自 Windows 媒体会话，不向系统报告会话的播放器可能被当作未在播放，可先加入保留名单。',
      'advanced.test': '测试弹窗',
      'advanced.testing': '正在打开提醒…',
      'advanced.tested': '已请求 Windows 打开测试提醒；若没看到窗口，请查看桌面或通知提示。',
      'advanced.testFailed': '无法打开提醒：{error}',
      'dock.pending': 'DeepSeek 专注 · 准备中',
      'dock.active': 'DeepSeek 专注 · 已关闭 {close} · 正在播放 {playing}',
      'dock.activeNoPlaying': 'DeepSeek 专注 · 已关闭 {close}',
      'dock.dry': 'DeepSeek 专注预演 · 将关闭 {close}',
      'dock.dryPlaying': 'DeepSeek 专注预演 · 将关闭 {close} · 正在播放 {playing}',
      'time.unknown': '未知时间',
      'stateUnsupported': '当前系统不支持。',
    }

    const CSS = [
      '.dsf-page{display:flex;flex-direction:column;gap:24px;width:100%;min-width:0;padding:8px 0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;box-sizing:border-box}',
      '.dsf-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}',
      '.dsf-title{margin:0;font-size:18px;line-height:28px;font-weight:500}',
      '.dsf-sub{margin:6px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);max-width:560px}',
      '.dsf-pill{display:inline-flex;align-items:center;gap:6px;flex:none;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:3px 10px;font-size:12px;line-height:18px;white-space:nowrap;background:var(--dsw-alias-bg-layer-1)}',
      '.dsf-dot{display:inline-block;flex:none;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}',
      '.dsf-dot.active,.dsf-dot.success{background:var(--dsw-alias-state-success-primary)}',
      '.dsf-dot.pending,.dsf-dot.warn{background:var(--dsw-alias-state-warn-primary)}',
      '.dsf-dot.unsupported,.dsf-dot.error{background:var(--dsw-alias-state-error-primary)}',
      '.dsf-banner{display:flex;align-items:flex-start;gap:9px;padding:11px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dsf-banner .dsf-dot{margin-top:6px}',
      '.dsf-banner.warn .dsf-dot{background:var(--dsw-alias-state-warn-primary)}',
      '.dsf-banner.error .dsf-dot{background:var(--dsw-alias-state-error-primary)}',
      '.dsf-section{display:flex;flex-direction:column;gap:10px;min-width:0}',
      '.dsf-section-title{margin:0;font-size:13px;line-height:22px;font-weight:500}',
      '.dsf-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);min-width:0;overflow:hidden}',
      '.dsf-row{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;padding:13px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dsf-row:last-child{border-bottom:none}',
      '.dsf-row-copy{min-width:0}',
      '.dsf-row-title{font-size:14px;line-height:20px}',
      '.dsf-row-desc{margin-top:3px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.dsf-switch{position:relative;display:inline-flex;align-items:center;flex:none;width:36px;height:21px;padding:2px;margin-top:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l2);cursor:pointer;box-sizing:border-box;transition:background .12s ease}',
      '.dsf-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary);justify-content:flex-end}',
      '.dsf-switch:disabled{opacity:.5;cursor:default}',
      '.dsf-switch:focus-visible,.dsf-button:focus-visible,.dsf-link:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.dsf-switch-knob{display:block;width:17px;height:17px;border-radius:50%;background:var(--dsw-alias-bg-base);box-sizing:border-box}',
      '.dsf-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:9px;min-height:28px}',
      '.dsf-toolbar-sticky{position:sticky;top:-4px;z-index:4;padding:6px 0;background:var(--dsw-alias-bg-base)}',
      '.dsf-button{display:inline-flex;align-items:center;justify-content:center;min-height:28px;padding:3px 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;box-sizing:border-box}',
      '.dsf-button:hover{background:var(--dsw-alias-bg-layer-2)}',
      '.dsf-button:disabled{opacity:.48;cursor:default}',
      '.dsf-button:disabled:hover{background:transparent}',
      '.dsf-button-primary{border-color:var(--dsw-alias-brand-primary);font-weight:500}',
      '.dsf-link{border:0;background:transparent;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-decoration:underline;cursor:pointer}',
      '.dsf-muted{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dsf-success{color:var(--dsw-alias-state-success-primary);font-size:12px;line-height:18px}',
      '.dsf-error{color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}',
      '.dsf-meta{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 14px;padding:11px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dsf-meta:last-child{border-bottom:none}',
      '.dsf-app{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;padding:9px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dsf-app:last-child{border-bottom:none}',
      '.dsf-app-copy{display:flex;flex-direction:column;flex:1 1 170px;min-width:0}',
      '.dsf-app-name{font-size:13px;line-height:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dsf-app-why{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dsf-tag{display:inline-flex;align-items:center;gap:5px;flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.dsf-app-action{flex:none;min-width:74px;text-align:right;font-size:12px;line-height:18px}',
      '.dsf-app-action.close{color:var(--dsw-alias-label-primary)}',
      '.dsf-app-action.remind{color:var(--dsw-alias-state-warn-primary)}',
      '.dsf-empty{padding:14px 16px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dsf-history{display:flex;flex-direction:column}',
      '.dsf-history-row{display:flex;align-items:flex-start;gap:10px;padding:8px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dsf-history-row:last-child{border-bottom:none}',
      '.dsf-history-time{flex:none;width:58px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}',
      '.dsf-history-text{min-width:0;flex:1 1 auto;font-size:12px;line-height:18px;overflow-wrap:anywhere}',
      '.dsf-history-error .dsf-history-text{color:var(--dsw-alias-state-error-primary)}',
      '.dsf-details{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}',
      '.dsf-details>summary{cursor:pointer;list-style:none;padding:12px 16px;font-size:13px;line-height:20px;font-weight:500;user-select:none}',
      '.dsf-details>summary::-webkit-details-marker{display:none}',
      '.dsf-details>summary::before{content:"＋";display:inline-block;width:18px;color:var(--dsw-alias-label-secondary);font-weight:400}',
      '.dsf-details[open]>summary::before{content:"－"}',
      '.dsf-advanced-inner{display:flex;flex-direction:column;gap:14px;padding:0 16px 16px}',
      '.dsf-field{display:flex;flex-direction:column;gap:5px;min-width:0}',
      '.dsf-field>span{font-size:12px;line-height:18px;font-weight:500}',
      '.dsf-field-title{font-size:12px;line-height:18px;font-weight:500}',
      '.dsf-field small{font-size:11px;line-height:17px;color:var(--dsw-alias-label-secondary)}',
      '.dsf-textarea,.dsf-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;padding:8px 10px;outline:none}',
      '.dsf-textarea{resize:vertical;min-height:86px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}',
      '.dsf-input{max-width:180px}',
      '.dsf-textarea:focus,.dsf-input:focus{border-color:var(--dsw-alias-brand-primary)}',
      '.dsf-textarea:focus-visible,.dsf-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dsf-two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}',
      '.dsf-two-col .dsf-field>small{min-height:34px}',
      '@media (max-width:480px){.dsf-two-col{grid-template-columns:1fr}.dsf-row{gap:16px}.dsf-app-action{min-width:56px}}',
      '.dsf-advanced-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px}',
      '.dsf-foot{font-size:11px;line-height:17px;color:var(--dsw-alias-label-secondary);margin:0}',
      '.dsf-dock{display:inline-flex;align-items:center;gap:6px;width:max-content;max-width:100%;box-sizing:border-box;margin:0 4px 2px;padding:3px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dsf-dock-text{min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.dsf-boost-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:13px 16px 0}',
      '.dsf-boost-head .dsf-row-desc{max-width:580px}',
      '.dsf-boost-value{flex:none;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.dsf-boost-control{display:flex;flex-direction:column;gap:4px;padding:10px 16px 0}',
      '.dsf-boost-slider{width:100%;margin:0;height:22px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}',
      '.dsf-boost-slider:disabled{cursor:default;opacity:.5}',
      '.dsf-boost-slider:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.dsf-boost-ticks{display:flex;justify-content:space-between;gap:4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);padding:0 2px 2px}',
      '.dsf-boost-tick.on{color:var(--dsw-alias-label-primary);font-weight:500}',
      '.dsf-boost-leveldesc{padding:0 16px 12px;min-height:36px}',
      '.dsf-boost-status{border-top:1px solid var(--dsw-alias-border-l1);padding:10px 16px 12px;display:flex;flex-direction:column;gap:7px}',
      '.dsf-boost-lines{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}',
      '.dsf-boost-line{display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.dsf-boost-line .dsf-dot{margin-top:5px}',
      '.dsf-boost-line.ok{color:var(--dsw-alias-label-primary)}',
      '.dsf-boost-line.error{color:var(--dsw-alias-state-error-primary)}',
      '.dsf-boost-current{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary)}',
      '.dsf-boost-unsaved{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.dsf-boost-warn{font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-left:3px solid var(--dsw-alias-state-warn-primary);border-radius:8px;padding:8px 10px}',
      '.dsf-boost-actions{display:flex;flex-wrap:wrap;align-items:center;gap:9px}',
      '.dsf-boost-hint{margin:0;padding:0 16px 12px;font-size:11px;line-height:17px;color:var(--dsw-alias-label-secondary)}',
    ].join('\n')

    function createObservable(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set(next) {
          if (Object.is(next, value)) return
          value = next
          for (const listener of [...listeners]) {
            try { listener() } catch { /* a failed subscriber must not break the store */ }
          }
        },
      }
    }

    function errorMessage(error) {
      if (error && typeof error.message === 'string') return error.message
      return String(error ?? 'unknown error')
    }

    function delay(ms) {
      return new Promise(resolve => setTimeout(resolve, ms))
    }

    function clampNumber(value, min, max, fallback) {
      const number = typeof value === 'number' ? value : Number(value)
      if (!Number.isFinite(number)) return fallback
      return Math.max(min, Math.min(max, Math.trunc(number)))
    }

    function parseLines(value) {
      const seen = new Set()
      const out = []
      for (const piece of String(value ?? '').split(/\r?\n/)) {
        const item = piece.trim().replace(/^["']|["']$/g, '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').trim().toLowerCase()
        if (!item || seen.has(item)) continue
        seen.add(item)
        out.push(item)
        if (out.length >= 500) break
      }
      return out
    }

    function settingsToDraft(input) {
      const s = input ?? {}
      return {
        enabled: s.enabled !== false,
        dryRun: s.dryRun !== false,
        closeOtherApps: s.closeOtherApps !== false,
        forceClose: s.forceClose === true,
        showReminders: s.showReminders !== false,
        enterDelayMs: clampNumber(s.enterDelayMs, 200, 15000, 900),
        pollIntervalMs: clampNumber(s.pollIntervalMs, 2000, 30000, 4000),
        boostLevel: clampNumber(s.boost && typeof s.boost === 'object' ? s.boost.level : undefined, 0, 4, 0),
        keepText: Array.isArray(s.keepProcesses) ? s.keepProcesses.join('\n') : '',
        extraGamesText: Array.isArray(s.extraGames) ? s.extraGames.join('\n') : '',
        extraMediaText: Array.isArray(s.extraMedia) ? s.extraMedia.join('\n') : '',
      }
    }

    function draftToPayload(draft) {
      return {
        enabled: draft.enabled === true,
        dryRun: draft.dryRun === true,
        closeOtherApps: draft.closeOtherApps !== false,
        forceClose: draft.forceClose === true,
        showReminders: draft.showReminders !== false,
        enterDelayMs: clampNumber(draft.enterDelayMs, 200, 15000, 900),
        pollIntervalMs: clampNumber(draft.pollIntervalMs, 2000, 30000, 4000),
        boost: { level: clampNumber(draft.boostLevel, 0, 4, 0) },
        keepProcesses: parseLines(draft.keepText),
        extraGames: parseLines(draft.extraGamesText),
        extraMedia: parseLines(draft.extraMediaText),
      }
    }

    function fingerprint(settings) {
      return JSON.stringify({
        enabled: settings.enabled === true,
        dryRun: settings.dryRun === true,
        closeOtherApps: settings.closeOtherApps !== false,
        forceClose: settings.forceClose === true,
        showReminders: settings.showReminders !== false,
        enterDelayMs: Number(settings.enterDelayMs),
        pollIntervalMs: Number(settings.pollIntervalMs),
        boostLevel: Number(settings.boost && typeof settings.boost === 'object' ? settings.boost.level : 0),
        keepProcesses: Array.isArray(settings.keepProcesses) ? settings.keepProcesses : [],
        extraGames: Array.isArray(settings.extraGames) ? settings.extraGames : [],
        extraMedia: Array.isArray(settings.extraMedia) ? settings.extraMedia : [],
      })
    }

    function createFocusStore() {
      const observable = createObservable({ data: null, error: '', loading: true })
      let inflight = null
      let accepting = false

      function acceptData(data) {
        accepting = true
        observable.set({ ...observable.getSnapshot(), data, error: '', loading: false })
        accepting = false
      }

      async function refresh() {
        if (inflight !== null) return inflight
        inflight = (async () => {
          try {
            const response = await fetch(ROUTE, {
              method: 'GET',
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
              cache: 'no-store',
            })
            if (!response.ok) throw new Error('HTTP ' + String(response.status))
            const data = await response.json()
            if (!accepting) observable.set({ data, error: '', loading: false })
            return data
          } catch (error) {
            observable.set({ ...observable.getSnapshot(), error: errorMessage(error), loading: false })
            return null
          } finally {
            inflight = null
          }
        })()
        return inflight
      }

      async function post(body) {
        let response
        try {
          response = await fetch(ROUTE, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { accept: 'application/json', 'content-type': 'application/json' },
            body: JSON.stringify(body),
          })
        } catch (error) {
          throw new Error(errorMessage(error))
        }
        let payload = null
        try { payload = await response.json() } catch { /* handled below */ }
        if (payload && payload.state) acceptData(payload.state)
        if (!response.ok || !payload || payload.ok !== true) {
          throw new Error((payload && typeof payload.error === 'string' && payload.error) || ('HTTP ' + String(response.status)))
        }
        return payload
      }

      return {
        observable,
        refresh,
        save: settings => post({ action: 'save', settings }),
        preview: settings => post({ action: 'preview', ...(settings === undefined ? {} : { settings }) }),
        testReminder: () => post({ action: 'test-reminder' }),
        clearHistory: () => post({ action: 'clear-history' }),
        restoreBoost: () => post({ action: 'restore-boost' }),
        read: () => observable.getSnapshot().data,
      }
    }

    function formatClock(at) {
      if (!Number.isFinite(at)) return ''
      try {
        return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      } catch {
        return ''
      }
    }

    function historyLine(t, item) {
      const name = item.name || ''
      const detail = item.detail || ''
      switch (item.kind) {
        case 'started': return t(detail === 'dry-run' ? 'history.startedDry' : 'history.started')
        case 'ended': return t('history.ended')
        case 'would-close': return t('history.wouldClose', { name })
        case 'closed': return t(detail === 'forced' ? 'history.forced' : 'history.closed', { name })
        case 'close-requested': return t('history.closeRequested', { name })
        case 'close-failed': return detail ? t('history.closeFailedDetail', { name, detail }) : t('history.closeFailedDetail', { name, detail: '—' })
        case 'remind': return detail ? t('history.remindDetail', { name, detail }) : t('history.remind', { name })
        case 'would-remind': return detail ? t('history.wouldRemindDetail', { name, detail }) : t('history.wouldRemind', { name })
        case 'error': return t('history.error', { detail: detail || name })
        case 'boost': {
          const level = t('boost.level.' + name)
          return detail ? t('history.boostDetail', { level, detail }) : t('history.boost', { level })
        }
        default: return detail || name || item.kind
      }
    }

    function outcomeText(t, decision) {
      const outcome = decision.outcome
      if (!outcome) return ''
      if (outcome.dryRun) return t('outcome.dryRun')
      if (outcome.exited) return t('outcome.exited')
      if (outcome.error) return t('outcome.close-failed')
      if (outcome.requested) return t('outcome.close-requested')
      return ''
    }

    function Switch({ checked, onChange, disabled, label, describedBy }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        className: 'dsf-switch',
        'aria-checked': checked ? 'true' : 'false',
        'aria-label': label,
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
        disabled: disabled === true,
        onClick: () => { if (!disabled) onChange(!checked) },
      }, h('span', { className: 'dsf-switch-knob' }))
    }

    function Glyph({ size = 18 }) {
      const s = Number.isFinite(size) ? size : 18
      return h('svg', {
        width: s, height: s, viewBox: '0 0 36 36', 'aria-hidden': true,
        style: { display: 'block' }, fill: 'none',
      },
      h('path', { d: 'M18 6.5A11.5 11.5 0 1 0 29.5 18', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }),
      h('path', { d: 'M18 10.2V18l5.2 3.3', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      h('path', { d: 'M25.7 7.2v4.7h4.7', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function PhasePill({ t, phase, dryRun }) {
      const previewing = dryRun === true && (phase === 'active' || phase === 'pending' || phase === 'idle')
      const cls = previewing ? 'pending'
        : phase === 'active' ? 'active'
          : phase === 'pending' ? 'pending' : phase === 'unsupported' ? 'unsupported' : ''
      const text = previewing ? t('phase.preview') : t('phase.' + phase)
      return h('span', { className: 'dsf-pill' }, h('span', { className: 'dsf-dot ' + cls }), h('span', null, text))
    }

    function FocusSettingsPage(props) {
      const { t, useFocus, store } = props
      const snap = useFocus(value => value)
      const data = snap.data
      const [draft, setDraft] = useState(null)
      const [dirty, setDirty] = useState(false)
      const [saving, setSaving] = useState(false)
      const [message, setMessage] = useState('')
      const [failure, setFailure] = useState('')
      const [previewing, setPreviewing] = useState(false)
      const [testing, setTesting] = useState(false)
      const [clearing, setClearing] = useState(false)
      const [restoringBoost, setRestoringBoost] = useState(false)
      const [testNotice, setTestNotice] = useState('')
      const [testFailure, setTestFailure] = useState('')
      const autoPreview = useRef(false)
      const currentDraft = draft ?? (data ? settingsToDraft(data.settings) : null)

      useEffect(() => {
        if (draft === null && data && data.settings) {
          setDraft(settingsToDraft(data.settings))
        }
      }, [data, draft])

      useEffect(() => {
        void store.refresh()
      }, [store])

      const runPreview = useCallback(async (override) => {
        setPreviewing(true)
        try {
          const payload = override ?? (currentDraft ? draftToPayload(currentDraft) : undefined)
          await store.preview(payload)
        } catch {
          // The Host stores its error in lastPreview; the state block reports it.
        } finally {
          setPreviewing(false)
        }
      }, [store, currentDraft])

      useEffect(() => {
        if (autoPreview.current || currentDraft === null || !data) return
        if (!data.supported || data.phase === 'active') return
        if (data.lastPreview !== null && data.lastPreview !== undefined) return
        autoPreview.current = true
        void runPreview()
      }, [data, currentDraft, runPreview])

      if (!data) {
        return h('div', { className: 'dsf-page' },
          h('style', null, CSS),
          h('h2', { className: 'dsf-title' }, t('page.title')),
          snap.error
            ? h('div', { className: 'dsf-banner error', role: 'alert' },
                h('span', { className: 'dsf-dot error' }),
                h('span', null, t('stateError', { error: snap.error })),
                h('button', { type: 'button', className: 'dsf-button', onClick: () => { void store.refresh() } }, t('retry')))
            : h('div', { className: 'dsf-muted' }, t('loading')))
      }

      const busyEditing = saving
      const patch = (field, value) => {
        setDraft(current => ({ ...(current ?? settingsToDraft(data.settings)), [field]: value }))
        setDirty(true)
        setMessage('')
        setFailure('')
      }

      async function saveDraft(target) {
        if (busyEditing) return
        const payload = draftToPayload(target)
        const wanted = fingerprint(payload)
        setSaving(true)
        setMessage('')
        setFailure('')
        let apiError = ''
        try {
          await store.save(payload)
        } catch (error) {
          apiError = errorMessage(error)
        }
        let confirmed = false
        let latest = null
        for (let attempt = 0; attempt < 10; attempt += 1) {
          await delay(attempt === 0 ? 120 : 240)
          latest = await store.refresh()
          if (latest && latest.settings && fingerprint(latest.settings) === wanted) {
            confirmed = true
            break
          }
        }
        if (confirmed) {
          // Let the next idle page projection run a preview with the reloaded
          // settings instead of sitting on the previous instance's empty table.
          autoPreview.current = false
          setDraft(settingsToDraft(latest.settings))
          setDirty(false)
          setMessage(t('save.saved'))
        } else {
          setFailure(t('save.failed', { error: apiError || t('save.notEffective') }))
        }
        setSaving(false)
      }

      const submit = () => { void saveDraft(currentDraft) }

      const keepDecision = (name) => {
        if (saving) return
        // Row-scoped "add to keep" only edits the draft. It must never persist
        // unrelated toggles the user has not explicitly saved (for example an
        // unsaved switch from preview to live mode).
        const already = parseLines(currentDraft.keepText).includes(name)
        if (!already) {
          const nextText = (currentDraft.keepText ? currentDraft.keepText + '\n' : '') + name
          setDraft({ ...currentDraft, keepText: nextText })
        }
        setDirty(true)
        setMessage(t('keep.added'))
        setFailure('')
      }

      const runTest = async () => {
        setTesting(true)
        setTestNotice('')
        setTestFailure('')
        try {
          await store.testReminder()
          setTestNotice(t('advanced.tested'))
        } catch (error) {
          setTestFailure(t('advanced.testFailed', { error: errorMessage(error) }))
        } finally {
          setTesting(false)
        }
      }

      const clear = async () => {
        setClearing(true)
        try { await store.clearHistory() } catch (error) { setFailure(errorMessage(error)) } finally { setClearing(false) }
      }

      const restoreBoostNow = async () => {
        setRestoringBoost(true)
        setFailure('')
        setMessage('')
        try {
          await store.restoreBoost()
          setMessage(t('boost.restored'))
        } catch (error) {
          setFailure(errorMessage(error))
        } finally {
          setRestoringBoost(false)
        }
      }

      const phase = data.phase
      const displayScan = phase === 'active'
        ? data.lastScan
        : (data.lastPreview ?? data.lastScan)
      const scanBusy = previewing || data.previewBusy
      const hasScan = displayScan !== null && displayScan !== undefined && displayScan.decisions !== undefined && !displayScan.error
      const scanFailed = hasScan && displayScan.processesKnown === false
      const isDry = data.settings.dryRun === true
      let description = t('desc.' + phase)
      if (phase === 'active' && isDry) description = t('desc.activeDry')
      else if (phase === 'idle' && data.deferredArmed) description = t('desc.deferred')
      else if (phase === 'idle' && isDry) description = t('desc.idleDry')

      const phaseClass = phase === 'active' ? (isDry ? 'pending' : 'active')
        : phase === 'pending' ? 'pending'
          : phase === 'unsupported' ? 'unsupported'
            : phase === 'idle' && isDry ? 'pending' : ''

      const toggleRow = (field, titleKey, descKey, disabled = false) => {
        const descId = 'dsf-desc-' + field
        return h('div', { className: 'dsf-row' },
          h('div', { className: 'dsf-row-copy' },
            h('div', { className: 'dsf-row-title' }, t(titleKey)),
            h('div', { className: 'dsf-row-desc', id: descId }, t(descKey))),
          h(Switch, {
            checked: currentDraft[field] === true,
            onChange: value => patch(field, value),
            disabled: disabled || busyEditing,
            label: t(titleKey),
            describedBy: descId,
          }))
      }

      const decisions = hasScan ? displayScan.decisions : []
      const scanWarnings = hasScan && Array.isArray(displayScan.warnings) ? displayScan.warnings : []
      const previewError = displayScan && displayScan.error ? displayScan.error : ''

      const boost = data.boost ?? null
      const boostSupported = boost !== null && boost.supported !== false
      const savedBoostLevel = clampNumber(data.settings.boost ? data.settings.boost.level : 0, 0, 4, 0)
      const draftBoostLevel = clampNumber(currentDraft.boostLevel, 0, 4, 0)
      const boostActiveNow = phase === 'active' && boost !== null && boost.active === true && !isDry
      const boostLines = []
      const pushBoostLine = (text, tone = 'ok') => { boostLines.push({ text, tone }) }
      if (savedBoostLevel > 0) {
        if (boost && boost.phase === 'error' && !boostActiveNow) {
          pushBoostLine(t('boost.state.error', { error: boost.lastError || '—' }), 'error')
        } else if (boost && boost.suppressed === true && !boostActiveNow) {
          pushBoostLine(t('boost.state.suppressed'), 'muted')
        } else if (isDry) {
          pushBoostLine(t('boost.state.preview'), 'muted')
        } else if (boostActiveNow) {
          const c = boost.counts || {}
          const priorityCount = Number(c.priority) || 0
          if (savedBoostLevel >= 1) {
            pushBoostLine(t('boost.f.priority.' + (boost.priorityClass === 'high' ? 'high' : 'aboveNormal'), { n: priorityCount }), priorityCount > 0 ? 'ok' : 'warn')
            if ((Number(c.eco) || 0) > 0) pushBoostLine(t('boost.f.eco.ok', { n: Number(c.eco) || 0 }), 'ok')
          }
          if (savedBoostLevel >= 2) {
            pushBoostLine(boost.ac === false ? t('boost.f.awake.off') : t('boost.f.awake.ac'), boost.ac !== false ? 'ok' : 'warn')
          }
          if (savedBoostLevel >= 3) {
            let powerText = t('boost.f.power.skipped')
            if (boost.power === 'applied') powerText = t('boost.f.power.applied')
            else if (boost.power === 'overridden') powerText = t('boost.f.power.overridden')
            else if (boost.power === 'failed') powerText = t('boost.f.power.failed')
            pushBoostLine(powerText, boost.power === 'applied' ? 'ok' : 'warn')
          }
          if (savedBoostLevel >= 4) pushBoostLine(t('boost.f.demote.ok', { n: Number(c.demote) || 0 }), 'ok')
          if (Array.isArray(boost.errors) && boost.errors.length > 0) {
            pushBoostLine(t('boost.partial', { detail: boost.errors[0] }), 'warn')
          }
          if (boost.lastError && !(Array.isArray(boost.errors) && boost.errors.includes(boost.lastError))) {
            pushBoostLine(t('boost.state.error', { error: boost.lastError }), 'error')
          }
          if (boost.suppressed === true) pushBoostLine(t('boost.state.suppressed'), 'muted')
        } else if (boost && (boost.phase === 'applying' || boost.phase === 'restoring')) {
          pushBoostLine(t('boost.state.' + boost.phase), 'muted')
        } else {
          pushBoostLine(t('boost.state.idle'), 'muted')
        }
      }
      const showEnergySaver = savedBoostLevel >= 3 && boost !== null && (
        boost.energySaver === true || (boost.probe !== null && boost.probe !== undefined && boost.probe.energySaver === true)
      )
      const canRestoreBoost = (boostActiveNow && boost.suppressed !== true)
        || (boost !== null && boost.phase === 'error')
      const boostStatusNodes = []
      if (boostActiveNow) {
        boostStatusNodes.push(h('div', { className: 'dsf-boost-current', key: 'current' },
          t('boost.state.active', { level: t('boost.level.' + savedBoostLevel) })))
      }
      if (boostLines.length > 0) {
        boostStatusNodes.push(h('ul', { className: 'dsf-boost-lines', key: 'lines' },
          boostLines.map((line, index) => h('li', {
            key: index,
            className: 'dsf-boost-line ' + line.tone,
          },
          h('span', { className: 'dsf-dot' + (line.tone === 'ok' ? ' active' : line.tone === 'warn' ? ' warn' : line.tone === 'error' ? ' error' : '') }),
          h('span', null, line.text)))))
      }
      if (boostSupported && draftBoostLevel !== savedBoostLevel) {
        boostStatusNodes.push(h('div', { className: 'dsf-boost-unsaved', key: 'unsaved' },
          t('boost.unsaved', {
            draft: t('boost.level.' + draftBoostLevel),
            current: t('boost.level.' + savedBoostLevel),
          })))
      }
      if (showEnergySaver) {
        boostStatusNodes.push(h('div', { className: 'dsf-boost-warn', key: 'energy' }, t('boost.energySaver')))
      }
      if (!boostSupported && data.supported) {
        boostStatusNodes.push(h('div', { className: 'dsf-muted', key: 'unavailable' }, t('boost.unavailable')))
      }
      if (canRestoreBoost) {
        boostStatusNodes.push(h('div', { className: 'dsf-boost-actions', key: 'actions' },
          h('button', {
            type: 'button', className: 'dsf-button', disabled: restoringBoost,
            'aria-label': t('boost.restoreAria'),
            onClick: () => { void restoreBoostNow() },
          }, restoringBoost ? t('boost.restoring') : t('boost.restore'))))
      }

      return h('div', { className: 'dsf-page' },
        h('style', null, CSS),
        h('div', { className: 'dsf-head' },
          h('div', null,
            h('h2', { className: 'dsf-title' }, t('page.title')),
            h('p', { className: 'dsf-sub' }, t('page.subtitle'))),
          h(PhasePill, { t, phase, dryRun: isDry })),
        h('div', { className: 'dsf-banner ' + (phase === 'unsupported' ? 'error' : '') },
          h('span', { className: 'dsf-dot ' + phaseClass }),
          h('span', null, description)),
        h('div', { className: 'dsf-toolbar dsf-toolbar-sticky' },
          h('button', {
            type: 'button', className: 'dsf-button dsf-button-primary',
            disabled: !dirty || saving, onClick: submit,
          }, saving ? t('saving') : t('save')),
          dirty && !saving ? h('span', { className: 'dsf-muted' }, t('dirty')) : null,
          message ? h('span', { className: 'dsf-success', role: 'status' }, message) : null,
          failure ? h('span', { className: 'dsf-error', role: 'alert' }, failure) : null),
        h('section', { className: 'dsf-section' },
          h('h3', { className: 'dsf-section-title' }, t('section.rules')),
          h('div', { className: 'dsf-card' },
            toggleRow('enabled', 'enabled.title', 'enabled.desc'),
            toggleRow('dryRun', 'dry.title', 'dry.desc'),
            toggleRow('closeOtherApps', 'closeOther.title', 'closeOther.desc'),
            toggleRow('forceClose', 'force.title', 'force.desc'),
            toggleRow('showReminders', 'remind.title', 'remind.desc'))),
        h('section', { className: 'dsf-section' },
          h('h3', { className: 'dsf-section-title' }, t('section.boost')),
          h('div', { className: 'dsf-card' },
            h('div', { className: 'dsf-boost-head' },
              h('div', { className: 'dsf-row-copy' },
                h('div', { className: 'dsf-row-desc' }, t('boost.desc'))),
              h('span', { className: 'dsf-boost-value' }, t('boost.level.' + draftBoostLevel))),
            h('div', { className: 'dsf-boost-control' },
              h('label', { className: 'dsf-field-title', htmlFor: 'dsf-boost-slider' }, t('boost.level')),
              h('input', {
                id: 'dsf-boost-slider', type: 'range', min: 0, max: 4, step: 1,
                className: 'dsf-boost-slider', value: draftBoostLevel,
                disabled: busyEditing || !boostSupported,
                'aria-label': t('boost.levelAria'),
                'aria-describedby': 'dsf-boost-leveldesc',
                'aria-valuetext': t('boost.level.' + draftBoostLevel),
                onChange: event => patch('boostLevel', clampNumber(event.target.value, 0, 4, 0)),
              }),
              h('div', { className: 'dsf-boost-ticks', 'aria-hidden': true },
                [0, 1, 2, 3, 4].map(level => h('span', {
                  key: level,
                  className: 'dsf-boost-tick' + (draftBoostLevel === level ? ' on' : ''),
                }, t('boost.level.' + level))))),
            h('div', { className: 'dsf-row-desc dsf-boost-leveldesc', id: 'dsf-boost-leveldesc' }, t('boost.desc.' + draftBoostLevel)),
            boostStatusNodes.length > 0
              ? h('div', { className: 'dsf-boost-status', 'aria-live': 'polite' }, boostStatusNodes)
              : null,
            h('p', { className: 'dsf-boost-hint' }, t('boost.hint')))),
        h('section', { className: 'dsf-section' },
          h('h3', { className: 'dsf-section-title' }, t('section.desktop')),
          h('div', { className: 'dsf-card' },
            h('div', { className: 'dsf-meta' },
              h('div', { className: 'dsf-muted' },
                hasScan
                  ? t('scan.at', { time: formatClock(displayScan.at) }) + ' · ' + t('scan.mode.' + (displayScan.mode || 'preview'))
                  : (phase === 'active' ? t('scan.activeEmpty') : t('scan.empty'))),
              h('div', { className: 'dsf-toolbar' },
                phase !== 'active'
                  ? h('button', {
                      type: 'button', className: 'dsf-button', disabled: scanBusy || !data.supported, onClick: () => { void runPreview() },
                    }, scanBusy ? t('scan.scanning') : t('scan.preview'))
                  : null),
              hasScan && !scanFailed ? h('div', { className: 'dsf-muted' },
                t('scan.summary', {
                  close: displayScan.summary.close,
                  remind: displayScan.summary.remind,
                  keep: displayScan.summary.keep,
                  skip: displayScan.summary.skip,
                })) : null),
            scanWarnings.length > 0
              ? h('div', { className: 'dsf-banner warn', style: { borderRadius: 0, borderLeft: 0, borderRight: 0, borderTop: 0 } },
                  h('span', { className: 'dsf-dot warn' }),
                  h('span', null, t('scan.warning', { warning: scanWarnings[0].message || scanWarnings[0].code })))
              : null,
            previewError && phase !== 'active'
              ? h('div', { className: 'dsf-empty dsf-error' }, previewError)
              : null,
            decisions.length === 0 && hasScan
              ? h('div', { className: 'dsf-empty' }, t(scanFailed ? 'scan.failed' : 'list.none'))
              : null,
            decisions.map(decision => {
              const appLabel = decision.title || decision.originalName || decision.name
              const namePart = decision.originalName && decision.originalName.toLowerCase() !== appLabel.toLowerCase()
                ? ' · ' + decision.originalName
                : ''
              return h('div', { className: 'dsf-app', key: decision.pid + ':' + decision.name + ':' + decision.action },
                h('div', { className: 'dsf-app-copy' },
                  h('div', { className: 'dsf-app-name', title: appLabel }, appLabel),
                  h('div', { className: 'dsf-app-why', title: t('reason.' + decision.reason) + namePart },
                    t('reason.' + decision.reason) + namePart)),
                h('span', { className: 'dsf-tag' }, t('kind.' + decision.kind)),
                h('span', { className: 'dsf-app-action ' + decision.action },
                  outcomeText(t, decision) || t('action.' + decision.action)),
                decision.action === 'close'
                  ? h('button', {
                      type: 'button', className: 'dsf-button', disabled: saving,
                      title: t('keep.add'),
                      'aria-label': t('keep.addAria', { name: appLabel }),
                      onClick: () => keepDecision(decision.name),
                    }, t('keep.add'))
                  : null)
            }))),
        h('section', { className: 'dsf-section' },
          h('div', { className: 'dsf-toolbar', style: { justifyContent: 'space-between' } },
            h('h3', { className: 'dsf-section-title' }, t('section.history')),
            data.history.length > 0
              ? h('button', { type: 'button', className: 'dsf-link', disabled: clearing, onClick: () => { void clear() } }, t('history.clear'))
              : null),
          h('div', { className: 'dsf-card dsf-history' },
            data.history.length === 0
              ? h('div', { className: 'dsf-empty' }, t('history.empty'))
              : data.history.map(item => h('div', {
                  className: 'dsf-history-row' + (item.kind === 'error' || item.kind === 'close-failed' ? ' dsf-history-error' : ''),
                  key: item.id,
                },
                h('span', { className: 'dsf-history-time' }, formatClock(item.at)),
                h('span', { className: 'dsf-history-text' }, historyLine(t, item)))))),
        h('details', { className: 'dsf-details' },
          h('summary', null, t('advanced.title')),
          h('div', { className: 'dsf-advanced-inner' },
            h('div', { className: 'dsf-field' },
              h('label', { className: 'dsf-field-title', htmlFor: 'dsf-focus-keep' }, t('advanced.keep.title')),
              h('small', null, t('advanced.keep.desc')),
              h('textarea', {
                id: 'dsf-focus-keep',
                className: 'dsf-textarea', rows: 7, spellCheck: false, value: currentDraft.keepText,
                disabled: busyEditing,
                onChange: event => patch('keepText', event.target.value),
              }),
              h('button', {
                type: 'button', className: 'dsf-link', style: { alignSelf: 'flex-start' }, disabled: busyEditing,
                onClick: () => {
                  const defaults = data.defaults && Array.isArray(data.defaults.keepProcesses) ? data.defaults.keepProcesses : []
                  patch('keepText', defaults.join('\n'))
                },
              }, t('advanced.restore'))),
            h('div', { className: 'dsf-two-col' },
              h('label', { className: 'dsf-field' },
                h('span', null, t('advanced.games.title')),
                h('small', null, t('advanced.games.desc')),
                h('textarea', {
                  className: 'dsf-textarea', rows: 4, spellCheck: false, value: currentDraft.extraGamesText,
                  disabled: busyEditing, onChange: event => patch('extraGamesText', event.target.value),
                })),
              h('label', { className: 'dsf-field' },
                h('span', null, t('advanced.media.title')),
                h('small', null, t('advanced.media.desc')),
                h('textarea', {
                  className: 'dsf-textarea', rows: 4, spellCheck: false, value: currentDraft.extraMediaText,
                  disabled: busyEditing, onChange: event => patch('extraMediaText', event.target.value),
                }))),
            h('div', { className: 'dsf-two-col' },
              h('label', { className: 'dsf-field' },
                h('span', null, t('advanced.delay.title')),
                h('small', null, t('advanced.delay.desc')),
                h('input', {
                  className: 'dsf-input', type: 'number', min: 200, max: 15000, step: 100,
                  value: currentDraft.enterDelayMs, disabled: busyEditing,
                  onChange: event => patch('enterDelayMs', event.target.value),
                })),
              h('label', { className: 'dsf-field' },
                h('span', null, t('advanced.interval.title')),
                h('small', null, t('advanced.interval.desc')),
                h('input', {
                  className: 'dsf-input', type: 'number', min: 2000, max: 30000, step: 500,
                  value: currentDraft.pollIntervalMs, disabled: busyEditing,
                  onChange: event => patch('pollIntervalMs', event.target.value),
                }))),
            h('div', { className: 'dsf-advanced-actions' },
              h('button', { type: 'button', className: 'dsf-button', disabled: testing || !data.supported, onClick: () => { void runTest() } },
                testing ? t('advanced.testing') : t('advanced.test')),
              testNotice ? h('span', { className: 'dsf-success', role: 'status' }, testNotice) : null,
              testFailure ? h('span', { className: 'dsf-error', role: 'alert' }, testFailure) : null),
            h('p', { className: 'dsf-foot' }, t('advanced.safety')))))
    }

    function FocusDock(props) {
      const { t, useFocus } = props
      const snap = useFocus(value => value)
      const data = snap.data
      if (!data || (data.phase !== 'active' && data.phase !== 'pending')) return null
      const dry = data.settings.dryRun === true
      const scan = data.lastScan
      const closeCount = dry
        ? (scan ? scan.summary.close : 0)
        : (Number.isFinite(data.sessionClosed) ? data.sessionClosed : 0)
      const playingCount = scan && Array.isArray(scan.playing) ? scan.playing.length : 0
      let text
      if (data.phase === 'pending') text = t('dock.pending')
      else if (dry) text = playingCount > 0
        ? t('dock.dryPlaying', { close: closeCount, playing: playingCount })
        : t('dock.dry', { close: closeCount })
      else if (playingCount > 0) text = t('dock.active', { close: closeCount, playing: playingCount })
      else text = t('dock.activeNoPlaying', { close: closeCount })

      return h('div', { className: 'dsf-dock', role: 'status', 'aria-live': 'polite' },
        h('style', null, CSS),
        h('span', { className: 'dsf-dot ' + (dry ? 'pending' : data.phase === 'pending' ? 'pending' : 'active') }),
        h('span', { className: 'dsf-dock-text' }, text))
    }

    function FocusGlyph({ size = 16 }) {
      return h(Glyph, { size })
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const store = createFocusStore()
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'deepseek-focus: dictionaries')
        ctx.effect(() => {
          let stopped = false
          let timer
          const tick = () => {
            if (stopped || document.hidden) return
            void store.refresh()
          }
          void store.refresh()
          timer = setInterval(tick, 2000)
          document.addEventListener('visibilitychange', tick)
          return () => {
            stopped = true
            clearInterval(timer)
            document.removeEventListener('visibilitychange', tick)
          }
        }, 'deepseek-focus: state polling')

        const injected = () => ({ hooks: { focus: store.observable }, store })
        const t = () => ctx.locale.bind(NS)

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'deepseek-focus',
          order: 35,
          label: () => t()('nav'),
          locale: NS,
          inject: injected,
        }, FocusSettingsPage))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'deepseek-focus',
        }, FocusGlyph))

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'deepseek-focus-status',
          order: 20,
          locale: NS,
          inject: injected,
        }, FocusDock))
      },
    }
  },
})
