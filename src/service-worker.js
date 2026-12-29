/* global self, caches, URL, fetch, Response */
const SHELL_CACHE = `leining-shell:${'__SHELL_VERSION__'}`
const DATA_CACHE = 'leining-sefaria-v1'
const SHELL_ASSETS = '__SHELL_ASSETS__'

self.addEventListener('install', (event) => {
  // Apply updates without requiring every open tab to be closed first.
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith('leining-shell:') && name !== SHELL_CACHE)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(SHELL_CACHE)
      return (await cache.match('/index.html')) || Response.error()
    }))
  } else if (url.origin === self.location.origin && SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(SHELL_CACHE).then(async (cache) => (await cache.match(request)) || fetch(request)))
  } else if (url.origin === 'https://www.sefaria.org' &&
    (url.pathname.startsWith('/api/texts/') || url.pathname.startsWith('/api/index/') ||
      url.pathname.startsWith('/api/calendars/next-read/'))) {
    event.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE)
      try {
        const response = await fetch(request)
        if (response.ok) await cache.put(request, response.clone())
        return response
      } catch (error) {
        const cached = await cache.match(request)
        if (cached) return cached
        throw error
      }
    })())
  }
})
