import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// Opt-in Windows integration test. Build tests/FocusTestTarget.cs as an exe
// (prefer a keep-listed name such as notepad.exe while the focus plugin is
// active), then run:
//   $env:FOCUS_DUMMY_EXE = 'C:\temp\notepad.exe'; node --test tests/win-close.integration.test.mjs
// The exe must be a small disposable WinForms window; see tests/FocusTestTarget.cs.
const exe = process.env.FOCUS_DUMMY_EXE
const run = exe ? test : test.skip
const here = path.dirname(fileURLToPath(import.meta.url))
const script = path.resolve(here, '..', 'win-close.ps1')
const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

function runClose(targets, force) {
  const payload = Buffer.from(JSON.stringify({ targets, force, graceMs: 600 }), 'utf8').toString('base64')
  const out = execFileSync(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script], {
    env: { ...process.env, DEEPSEEK_FOCUS_CLOSE_JSON_BASE64: payload },
    encoding: 'utf8', windowsHide: true, timeout: 15000,
  })
  return JSON.parse(out.trim())
}

function alive(pid) {
  try { process.kill(pid, 0); return true } catch { return false }
}

function processStartMs(pid) {
  const out = execFileSync(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    `([DateTimeOffset](Get-Process -Id ${pid}).StartTime).ToUnixTimeMilliseconds()`], {
    encoding: 'utf8', windowsHide: true, timeout: 15000,
  })
  return Number(out.trim())
}

const children = []
async function launch(extra = []) {
  const child = spawn(exe, extra, { stdio: 'ignore', windowsHide: false })
  children.push(child)
  await sleep(1600)
  assert.ok(alive(child.pid), 'dummy window should be running')
  return child.pid
}

function killRemaining() {
  for (const child of children) {
    if (child.exitCode === null) {
      try { child.kill() } catch { /* already gone */ }
    }
  }
}

run('name mismatch and PID-reuse checks never force-kill a different process', async () => {
  try {
    const pid = await launch()
    const name = path.basename(exe, path.extname(exe))

    const mismatch = runClose([{ pid, name: name + '-not-the-process' }], true)
    assert.equal(mismatch.ok, true)
    assert.equal(mismatch.results[0].error, 'process-name-mismatch')
    assert.equal(mismatch.results[0].exited, false)
    assert.equal(mismatch.results[0].forced, false)
    assert.ok(alive(pid), 'name mismatch must survive a force request')

    const staleStart = runClose([{ pid, name, start: 1 }], true)
    assert.equal(staleStart.ok, true)
    assert.equal(staleStart.results[0].error, 'process-identity-changed')
    assert.equal(staleStart.results[0].exited, false)
    assert.equal(staleStart.results[0].forced, false)
    assert.ok(alive(pid), 'start-time mismatch must survive a force request')

    const start = processStartMs(pid)
    const normal = runClose([{ pid, name, start }], false)
    assert.equal(normal.ok, true)
    assert.equal(normal.results[0].requested, true)
    assert.equal(normal.results[0].exited, true)
    assert.equal(normal.results[0].forced, false)
    await sleep(300)
    assert.equal(alive(pid), false, 'matching identity closes normally')
  } finally {
    killRemaining()
  }
})

run('forceClose only force-kills a target that accepted the normal close request', async () => {
  try {
    const pid = await launch(['--ignore-close'])
    const name = path.basename(exe, path.extname(exe))
    const start = processStartMs(pid)

    const gentle = runClose([{ pid, name, start }], false)
    assert.equal(gentle.results[0].requested, true)
    assert.equal(gentle.results[0].exited, false)
    assert.equal(gentle.results[0].forced, false)
    assert.ok(alive(pid), 'stubborn target should stay without forceClose')

    const forced = runClose([{ pid, name, start }], true)
    assert.equal(forced.results[0].requested, true)
    assert.equal(forced.results[0].exited, true)
    assert.equal(forced.results[0].forced, true)
    await sleep(300)
    assert.equal(alive(pid), false, 'matching stubborn target should exit when forced')
  } finally {
    killRemaining()
  }
})
