import type { ReadingPosition, VerseBookmark } from '../types'
import { validScrollFontScale } from '../config/scrollConfig'
import { bookmarkKey, isVerseBookmark, parseBookmarks } from './bookmarks'

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api'
const ACCESS_KEY = 'leining_oidc_access'
const REFRESH_KEY = 'leining_oidc_refresh'
const NAME_KEY = 'leining_oidc_name'
const VERIFIER_KEY = 'leining_oidc_verifier'
const STATE_KEY = 'leining_oidc_state'
const RETURN_KEY = 'leining_oidc_return'
const PENDING_PREFIX = 'leining_oidc_pending:'
const PROFILE_PREFIX = 'leining_oidc_profile:'
const BOOKMARK_CACHE_PREFIX = 'leining_bookmark_cache:'
const BOOKMARK_PENDING_PREFIX = 'leining_bookmark_pending:'

export type UserData = {
  highlights: string[]
  wpm: number
  position: ReadingPosition | null
  scrollFontScale: number
}

type Tokens = { access_token: string; refresh_token?: string; id_token?: string }
type Claims = { sub?: string; exp?: number; name?: string; preferred_username?: string; email?: string }
type Pending = Partial<UserData>

class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

let accessToken = localStorage.getItem(ACCESS_KEY)
let refreshToken = localStorage.getItem(REFRESH_KEY)
let userName = localStorage.getItem(NAME_KEY) || ''
let refreshTimer: ReturnType<typeof setTimeout> | undefined
let refreshing: Promise<void> | null = null
let saving: Promise<void> | null = null
let savingBookmarks: Promise<void> | null = null
let initialization: Promise<string | null> | null = null

function claims(token: string): Claims {
  const payload = token.split('.')[1]
  if (!payload) throw new Error('Invalid token')
  const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (c) => c.charCodeAt(0)))) as Claims
}

function randomString(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function redirectUri(): string {
  return `${window.location.origin}/`
}

async function readJson<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!/^application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(contentType)) {
    throw new Error(`Expected JSON from ${response.url}, received ${contentType || 'no content type'}. Check the API reverse proxy.`)
  }
  try {
    return await response.json() as T
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Invalid JSON from ${response.url}`)
    throw error
  }
}

async function tokenRequest(path: string, params: URLSearchParams): Promise<Tokens> {
  const response = await fetch(`${API_BASE}/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  })
  if (!response.ok) throw new HttpError(`Authentication failed (${response.status})`, response.status)
  const tokens = await readJson<Tokens>(response)
  if (!tokens.access_token || !claims(tokens.access_token).sub) throw new Error('Invalid access token')
  return tokens
}

function scheduleRefresh(): void {
  clearTimeout(refreshTimer)
  if (!accessToken || !refreshToken) return
  const exp = claims(accessToken).exp
  if (!exp) return
  refreshTimer = setTimeout(() => {
    refreshAccessToken().catch(reportError)
  }, Math.max(exp * 1000 - Date.now() - 60000, 5000))
}

function applyTokens(tokens: Tokens, freshLogin = false): void {
  accessToken = tokens.access_token
  if (freshLogin) refreshToken = null
  if (tokens.refresh_token) refreshToken = tokens.refresh_token
  const identity = claims(tokens.id_token || tokens.access_token)
  userName = identity.name || identity.preferred_username || identity.email ||
    (!freshLogin && userName) || claims(tokens.access_token).sub || ''
  localStorage.setItem(ACCESS_KEY, accessToken)
  localStorage.setItem(NAME_KEY, userName)
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken)
  else localStorage.removeItem(REFRESH_KEY)
  scheduleRefresh()
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError && /fetch|network|load failed/i.test(error.message)
}

function reportError(error: unknown): void {
  // Being offline is expected: queued changes are retried later.
  if (isNetworkError(error)) return
  console.error('Authentication or synchronization error:', error)
  window.dispatchEvent(new CustomEvent('leining-sync-error', { detail: error instanceof Error ? error.message : String(error) }))
}

export function getCurrentUser(): string | null {
  return accessToken ? claims(accessToken).sub ?? null : null
}

export function getUserName(): string {
  return userName
}

export async function login(): Promise<void> {
  const response = await fetch(`${API_BASE}/auth/config`)
  if (!response.ok) throw new Error(`Authentication configuration failed (${response.status})`)
  const config = await readJson<{ issuer: string; clientId: string }>(response)
  const discovery = await fetch(`${config.issuer}/.well-known/openid-configuration`)
  if (!discovery.ok) throw new Error('OIDC discovery failed')
  const metadata = await readJson<{ authorization_endpoint: string }>(discovery)
  const verifier = randomString()
  const state = randomString()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  sessionStorage.setItem(VERIFIER_KEY, verifier)
  sessionStorage.setItem(STATE_KEY, state)
  const currentParams = new URLSearchParams(window.location.search)
  sessionStorage.setItem(RETURN_KEY, currentParams.has('code') || currentParams.has('error')
    ? window.location.pathname
    : `${window.location.pathname}${window.location.search}`)
  const params = new URLSearchParams({
    response_type: 'code', client_id: config.clientId, redirect_uri: redirectUri(),
    scope: 'openid profile email offline_access', state, code_challenge: challenge, code_challenge_method: 'S256',
  })
  window.location.assign(`${metadata.authorization_endpoint}?${params}`)
}

async function refreshAccessToken(): Promise<void> {
  if (refreshing) return refreshing
  if (!refreshToken) throw new Error('No refresh token available')
  const token = refreshToken
  refreshing = tokenRequest('refresh', new URLSearchParams({ refresh_token: token })).then((tokens) => {
    if (refreshToken === token) applyTokens(tokens)
  }).catch((error: unknown) => {
    if (refreshToken === token && error instanceof HttpError && (error.status === 400 || error.status === 401)) {
      expireSession()
    }
    throw error
  }).finally(() => { refreshing = null })
  return refreshing
}

async function api(path: string, options: RequestInit = {}, retried = false): Promise<Response> {
  if (!accessToken) throw new Error('Not authenticated')
  const user = getCurrentUser()
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers, Authorization: `Bearer ${accessToken}` },
  })
  if (response.status === 401 && !retried && refreshToken) {
    await refreshAccessToken()
    if (getCurrentUser() !== user) throw new Error('Account changed during synchronization')
    return api(path, options, true)
  }
  if (response.status === 401 && getCurrentUser() === user) expireSession()
  if (!response.ok) throw new Error(`Synchronization failed (${response.status})`)
  return response
}

async function initialize(): Promise<string | null> {
  const params = new URLSearchParams(window.location.search)
  if (params.has('error')) throw new Error(`OIDC authorization failed: ${params.get('error')}`)
  const code = params.get('code')
  if (code) {
    const verifier = sessionStorage.getItem(VERIFIER_KEY)
    if (!verifier || params.get('state') !== sessionStorage.getItem(STATE_KEY)) throw new Error('Invalid OIDC state')
    const tokens = await tokenRequest('token', new URLSearchParams({ code, code_verifier: verifier, redirect_uri: redirectUri() }))
    applyTokens(tokens, true)
    sessionStorage.removeItem(VERIFIER_KEY)
    sessionStorage.removeItem(STATE_KEY)
    const returnPath = sessionStorage.getItem(RETURN_KEY) || '/'
    sessionStorage.removeItem(RETURN_KEY)
    window.history.replaceState(null, '', returnPath)
  }
  if (accessToken) {
    const exp = claims(accessToken).exp
    if (!exp || exp * 1000 - Date.now() < 60000) {
      if (refreshToken) {
        try {
          await refreshAccessToken()
        } catch (error) {
          if (!(error instanceof TypeError)) throw error
          console.warn('Token refresh unavailable; using the saved session offline.', error)
        }
      }
      else if (!exp || exp * 1000 <= Date.now()) {
        logoutUser()
        return null
      }
    } else scheduleRefresh()
  }
  return getCurrentUser()
}

export function initializeAuth(): Promise<string | null> {
  initialization ??= initialize()
  return initialization
}

export function logoutUser(): void {
  accessToken = null
  refreshToken = null
  userName = ''
  clearTimeout(refreshTimer)
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(NAME_KEY)
}

function expireSession(): void {
  logoutUser()
  sessionStorage.setItem('leining_auth_expired', '1')
  window.dispatchEvent(new Event('leining-session-expired'))
}

function readPending(user: string): Pending {
  const raw = localStorage.getItem(PENDING_PREFIX + user)
  return raw ? JSON.parse(raw) as Pending : {}
}

export async function flushUserData(user: string): Promise<void> {
  if (saving) {
    await saving
    if (getCurrentUser() === user && Object.keys(readPending(user)).length) return flushUserData(user)
    return
  }
  saving = (async () => {
    while (getCurrentUser() === user) {
      const pending = readPending(user)
      if (!Object.keys(pending).length) return
      await api('/user/data', { method: 'PUT', body: JSON.stringify(pending) })
      const remaining = readPending(user)
      for (const key of Object.keys(pending) as (keyof Pending)[]) {
        if (JSON.stringify(remaining[key]) === JSON.stringify(pending[key])) delete remaining[key]
      }
      if (Object.keys(remaining).length) localStorage.setItem(PENDING_PREFIX + user, JSON.stringify(remaining))
      else localStorage.removeItem(PENDING_PREFIX + user)
    }
  })().finally(() => { saving = null })
  return saving
}

export function saveUserData(user: string, data: Pending): void {
  localStorage.setItem(PENDING_PREFIX + user, JSON.stringify({ ...readPending(user), ...data }))
  const profile = localStorage.getItem(PROFILE_PREFIX + user)
  if (profile) localStorage.setItem(PROFILE_PREFIX + user, JSON.stringify({ ...JSON.parse(profile), ...data }))
  flushUserData(user).catch(reportError)
}

export async function loadUserData(user: string): Promise<UserData> {
  let data: UserData
  try {
    await flushUserData(user)
    const response = await api('/user/data')
    data = { ...await readJson<UserData>(response), ...readPending(user) }
    localStorage.setItem(PROFILE_PREFIX + user, JSON.stringify(data))
  } catch (error) {
    const profile = localStorage.getItem(PROFILE_PREFIX + user)
    if (!(error instanceof TypeError) || !profile) throw error
    data = { ...JSON.parse(profile) as UserData, ...readPending(user) }
    console.warn('Using the saved profile while synchronization is unavailable.', error)
  }
  if (!validScrollFontScale(data.scrollFontScale)) {
    throw new Error('Invalid scroll font size from server; update the API backend')
  }
  return data
}

type BookmarkChange = VerseBookmark & { saved: boolean }

function readPendingBookmarks(user: string): BookmarkChange[] {
  const raw = localStorage.getItem(BOOKMARK_PENDING_PREFIX + user)
  if (!raw) return []
  const value: unknown = JSON.parse(raw)
  if (!Array.isArray(value) || !value.every((item) =>
    isVerseBookmark(item) && 'saved' in item && typeof item.saved === 'boolean')) {
    throw new Error('Invalid pending verse bookmarks')
  }
  return value
}

export async function flushBookmarks(user: string): Promise<void> {
  if (savingBookmarks) {
    await savingBookmarks
    if (getCurrentUser() === user && readPendingBookmarks(user).length) return flushBookmarks(user)
    return
  }
  savingBookmarks = (async () => {
    while (getCurrentUser() === user) {
      const change = readPendingBookmarks(user)[0]
      if (!change) return
      await api('/user/bookmarks', { method: 'PUT', body: JSON.stringify(change) })
      const remaining = readPendingBookmarks(user)
      const index = remaining.findIndex((item) => bookmarkKey(item) === bookmarkKey(change) && item.saved === change.saved)
      if (index >= 0) remaining.splice(index, 1)
      if (remaining.length) localStorage.setItem(BOOKMARK_PENDING_PREFIX + user, JSON.stringify(remaining))
      else localStorage.removeItem(BOOKMARK_PENDING_PREFIX + user)
    }
  })().finally(() => { savingBookmarks = null })
  return savingBookmarks
}

export function saveBookmarkChange(user: string, bookmark: VerseBookmark, saved: boolean): void {
  const changes = readPendingBookmarks(user).filter((item) => bookmarkKey(item) !== bookmarkKey(bookmark))
  changes.push({ ...bookmark, saved })
  localStorage.setItem(BOOKMARK_PENDING_PREFIX + user, JSON.stringify(changes))
  cacheBookmarks(user, applyBookmarkChanges(readCachedBookmarks(user), changes))
  flushBookmarks(user).catch(reportError)
}

function readCachedBookmarks(user: string): VerseBookmark[] {
  const raw = localStorage.getItem(BOOKMARK_CACHE_PREFIX + user)
  return raw ? parseBookmarks(JSON.parse(raw)) : []
}

function cacheBookmarks(user: string, bookmarks: VerseBookmark[]): void {
  localStorage.setItem(BOOKMARK_CACHE_PREFIX + user, JSON.stringify(bookmarks))
}

function applyBookmarkChanges(bookmarks: VerseBookmark[], changes: BookmarkChange[]): VerseBookmark[] {
  const merged = new Map(bookmarks.map((bookmark) => [bookmarkKey(bookmark), bookmark]))
  for (const change of changes) {
    if (change.saved) merged.set(bookmarkKey(change), { book: change.book, chapter: change.chapter, verse: change.verse })
    else merged.delete(bookmarkKey(change))
  }
  return [...merged.values()]
}

export async function loadUserBookmarks(user: string): Promise<VerseBookmark[]> {
  try {
    await flushBookmarks(user)
    const response = await api('/user/bookmarks')
    const bookmarks = applyBookmarkChanges(parseBookmarks(await readJson<unknown>(response)), readPendingBookmarks(user))
    cacheBookmarks(user, bookmarks)
    return bookmarks
  } catch (error) {
    if (!isNetworkError(error)) throw error
    return applyBookmarkChanges(readCachedBookmarks(user), readPendingBookmarks(user))
  }
}

function retrySync(user: string): void {
  Promise.all([flushUserData(user), flushBookmarks(user)]).then(() => {
    window.dispatchEvent(new Event('leining-sync-success'))
  }).catch(reportError)
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !accessToken) return
  const exp = claims(accessToken).exp
  if (refreshToken && (!exp || exp * 1000 - Date.now() < 60000)) refreshAccessToken().catch(reportError)
  const user = getCurrentUser()
  if (user) retrySync(user)
})

window.addEventListener('online', () => {
  const user = getCurrentUser()
  if (user) retrySync(user)
})
