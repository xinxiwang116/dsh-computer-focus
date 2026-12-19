import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientPath = path.resolve(here, '..', 'client.js')

test('client module registers dictionaries, slots and polling', async () => {
  let loaded
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} }
  globalThis.window = {
    __ModuleLoader__: {
      load(spec) { loaded = spec },
    },
  }

  await import(pathToFileURL(clientPath).href)
  assert.ok(loaded, 'client module registered')
  assert.equal(loaded.id, 'dsh-computer-focus', 'client id must match package.json name')

  const ReactStub = {
    createElement: () => null,
    useCallback: fn => fn,
    useEffect: () => {},
    useRef: value => ({ current: value }),
    useState: value => [value, () => {}],
  }
  const plugin = loaded.factory(name => {
    if (name === 'react') return ReactStub
    throw new Error('unexpected require: ' + name)
  })
  assert.deepEqual(plugin.inject, ['slots', 'locale'])

  let dictionaries
  const registrations = []
  let pollingCleanup
  const ctx = {
    effect(factory, label) {
      const cleanup = factory()
      if (label === 'deepseek-focus: state polling') pollingCleanup = cleanup
      return () => {}
    },
    locale: {
      register(ns, dicts) { dictionaries = { ns, dicts }; return () => {} },
      bind: () => key => key,
    },
    slots: {
      inject(name, callback) { callback(); return () => {} },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  }

  try {
    plugin.apply(ctx)
    assert.equal(dictionaries.ns, 'deepseek.focus')
    const enKeys = Object.keys(dictionaries.dicts.en).sort()
    const zhKeys = Object.keys(dictionaries.dicts.zh).sort()
    assert.deepEqual(zhKeys, enKeys, 'English and Chinese dictionaries must have matching keys')
    assert.ok(enKeys.length > 100)
    for (const key of enKeys) {
      assert.ok(dictionaries.dicts.en[key].trim().length > 0, `empty EN: ${key}`)
      assert.ok(dictionaries.dicts.zh[key].trim().length > 0, `empty ZH: ${key}`)
    }

    const source = fs.readFileSync(clientPath, 'utf8')
    const used = [...source.matchAll(/\bt\('([a-zA-Z0-9_.-]+)'/g)].map(match => match[1]).filter(key => !key.endsWith('.'))
    const missing = [...new Set(used)].filter(key => !(key in dictionaries.dicts.en))
    assert.deepEqual(missing, [], 'literal t() keys must exist in the dictionary')
    for (const prefix of ['phase.', 'desc.', 'kind.', 'action.', 'reason.', 'scan.mode.']) {
      assert.ok(Object.keys(dictionaries.dicts.en).some(key => key.startsWith(prefix)), 'missing prefix ' + prefix)
    }

    assert.equal(registrations.length, 3)
    assert.deepEqual(registrations.map(r => r.options.name).sort(), [
      'conversation.composer.dock', 'settings.section', 'settings.section.icon',
    ])
    const settings = registrations.find(r => r.options.name === 'settings.section')
    assert.equal(settings.options.id, 'deepseek-focus')
    assert.equal(settings.options.label(), 'nav')
    const injected = settings.options.inject()
    assert.equal(typeof injected.hooks.focus.getSnapshot, 'function')
    assert.equal(typeof injected.hooks.focus.subscribe, 'function')
    assert.equal(typeof injected.store.save, 'function')
    assert.equal(typeof injected.store.preview, 'function')
    assert.equal(typeof injected.store.refresh, 'function')
    assert.equal(typeof pollingCleanup, 'function')
  } finally {
    if (typeof pollingCleanup === 'function') pollingCleanup()
  }
})
