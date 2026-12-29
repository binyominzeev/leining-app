import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

test('signed-in profile and queued highlights survive offline reload and sync on reconnect', async (t) => {
  const originalWarn = console.warn
  const originalError = console.error
  console.warn = () => {}
  console.error = () => {}
  t.after(() => { console.warn = originalWarn; console.error = originalError })
  const token = `x.${Buffer.from(JSON.stringify({ sub: 'alice', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.x`
  const store = new Map([['leining_oidc_access', token]])
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  }
  globalThis.sessionStorage = globalThis.localStorage
  globalThis.window = new EventTarget()
  globalThis.window.location = { search: '', origin: 'https://example.test' }
  globalThis.document = new EventTarget()
  globalThis.document.visibilityState = 'visible'
  globalThis.CustomEvent = class extends Event {
    constructor(type, options) { super(type); this.detail = options.detail }
  }
  let online = true
  let remote = { highlights: ['old'], wpm: 75, position: null, scrollFontScale: 100 }
  globalThis.fetch = async (url, options = {}) => {
    if (!online) throw new TypeError('Network unavailable')
    if (url.endsWith('/user/bookmarks')) return new Response('[]', { headers: { 'content-type': 'application/json' } })
    if (options.method === 'PUT') remote = { ...remote, ...JSON.parse(options.body) }
    return new Response(JSON.stringify(remote), { headers: { 'content-type': 'application/json' } })
  }
  const result = await build({
    entryPoints: ['src/utils/auth.ts'], bundle: true, write: false, format: 'esm',
    define: { 'import.meta.env.VITE_API_URL': '"/api"' },
  })
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`
  const auth = await import(moduleUrl)
  assert.equal(await auth.initializeAuth(), 'alice')
  assert.deepEqual((await auth.loadUserData('alice')).highlights, ['old'])
  online = false
  auth.saveUserData('alice', { highlights: ['new'] })
  await new Promise((resolve) => setImmediate(resolve))
  const expiredToken = `x.${Buffer.from(JSON.stringify({ sub: 'alice', exp: 1 })).toString('base64url')}.x`
  store.set('leining_oidc_access', expiredToken)
  store.set('leining_oidc_refresh', 'refresh-token')
  globalThis.window = new EventTarget()
  globalThis.window.location = { search: '', origin: 'https://example.test' }
  globalThis.document = new EventTarget()
  const reloaded = await import(`${moduleUrl}#reload`)
  assert.equal(await reloaded.initializeAuth(), 'alice')
  assert.deepEqual((await reloaded.loadUserData('alice')).highlights, ['new'])
  assert.deepEqual(remote.highlights, ['old'])
  const errors = []
  globalThis.window.addEventListener('leining-sync-error', (event) => errors.push(event.detail))
  const verse = { book: 'Genesis', chapter: 1, verse: 1 }
  reloaded.saveBookmarkChange('alice', verse, true)
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(await reloaded.loadUserBookmarks('alice'), [verse])
  assert.deepEqual(errors, [])
  store.delete('leining_bookmark_pending:alice')
  assert.deepEqual(await reloaded.loadUserBookmarks('alice'), [verse])
  online = true
  globalThis.window.dispatchEvent(new Event('online'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(remote.highlights, ['new'])
  assert.equal(store.has('leining_oidc_pending:alice'), false)
  assert.equal(store.has('leining_oidc_profile:bob'), false)
  globalThis.fetch = async () => new Response('server error', { status: 500 })
  await assert.rejects(reloaded.loadUserData('alice'), /Synchronization failed \(500\)/)
})

test('service worker caches public reading data and never intercepts account requests', async () => {
  const handlers = {}
  const entries = new Map()
  let online = true
  const cache = {
    addAll: async (urls) => { for (const url of urls) entries.set(url, new Response('shell')) },
    match: async (request) => entries.get(typeof request === 'string' ? request : request.url)?.clone(),
    put: async (request, response) => entries.set(request.url, response),
  }
  const context = {
    self: {
      location: { origin: 'https://app.test' },
      clients: { claim: async () => {} },
      skipWaiting: async () => {},
      addEventListener: (name, handler) => { handlers[name] = handler },
    },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    URL, Response,
    fetch: async () => {
      if (!online) throw new TypeError('offline')
      return new Response('reading')
    },
  }
  const source = readFileSync(new URL('../src/service-worker.js', import.meta.url), 'utf8')
    .replace("'__SHELL_ASSETS__'", JSON.stringify(['/index.html', '/assets/app.js']))
    .replace("'__SHELL_VERSION__'", '"test"')
  runInNewContext(source, context)
  let pending
  handlers.install({ waitUntil: (promise) => { pending = promise } })
  await pending
  assert.ok(entries.has('/index.html'))
  const request = { method: 'GET', url: 'https://www.sefaria.org/api/texts/Genesis', mode: 'cors' }
  const dispatch = (req) => {
    let response
    handlers.fetch({ request: req, respondWith: (promise) => { response = promise } })
    return response
  }
  assert.equal(await (await dispatch(request)).text(), 'reading')
  online = false
  assert.equal(await (await dispatch(request)).text(), 'reading')
  assert.equal(await (await dispatch({ method: 'GET', url: 'https://app.test/a/1/1', mode: 'navigate' })).text(), 'shell')
  assert.equal(dispatch({ method: 'GET', url: 'https://app.test/api/user/data', mode: 'cors' }), undefined)
  assert.equal(dispatch({ method: 'PUT', url: 'https://app.test/api/user/data', mode: 'cors' }), undefined)
})
