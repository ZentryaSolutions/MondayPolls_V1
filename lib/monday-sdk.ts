'use client'

// monday.com SDK integration
// This will be loaded from the monday.com platform when running inside monday code

declare global {
  interface Window {
    monday?: MondaySDK
    /** In Host on Monday iframe, SDK is often injected as mondaySdk() — call it to get the client. */
    mondaySdk?: () => MondaySDK
  }
}

interface MondaySDK {
  init: () => void
  get: (type: string, options?: Record<string, unknown>) => Promise<{ data: unknown }>
  listen: (type: string, callback: (res: { data: unknown }) => void) => void
  execute: (type: string, options?: Record<string, unknown>) => Promise<{ data: unknown }>
  api: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<{ data: unknown }>
  storage: {
    instance: {
      getItem: (key: string) => Promise<{ data: { value: string | null } }>
      setItem: (key: string, value: string) => Promise<{ data: unknown }>
    }
  }
}

interface MondayContext {
  user?: {
    id: string
    name: string
    email: string
    isAdmin: boolean
    isGuest: boolean
  }
  account?: {
    id: string
    name: string
  }
  boardId?: number
  itemId?: number
  theme?: 'light' | 'dark'
}

let mondayInstance: MondaySDK | null = null
let contextData: MondayContext | null = null

export function initMondaySDK(): Promise<MondaySDK | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(null)
      return
    }

    if (mondayInstance) {
      resolve(mondayInstance)
      return
    }

    // Host on Monday iframe often injects window.mondaySdk() — must call to get client
    if (typeof window.mondaySdk === 'function') {
      try {
        mondayInstance = window.mondaySdk()
        if (mondayInstance) {
          if (typeof mondayInstance.init === 'function') mondayInstance.init()
          resolve(mondayInstance)
          return
        }
      } catch (e) {
        console.warn('[monday] mondaySdk() failed:', e)
      }
    }

    // Some environments inject pre-created window.monday
    if (window.monday) {
      mondayInstance = window.monday
      if (typeof mondayInstance.init === 'function') mondayInstance.init()
      resolve(mondayInstance)
      return
    }

    // In iframe (e.g. Host on Monday) SDK might load after our app — try loading from CDN once
    if (typeof window !== 'undefined' && window.self !== window.top && !(window as unknown as { __mondaySdkLoadAttempted?: boolean }).__mondaySdkLoadAttempted) {
      (window as unknown as { __mondaySdkLoadAttempted?: boolean }).__mondaySdkLoadAttempted = true
      const script = document.createElement('script')
      script.src = 'https://cdn.jsdelivr.net/npm/monday-sdk-js@0.5.7/dist/main.js'
      script.async = true
      script.onload = () => {
        if (typeof window.mondaySdk === 'function') {
          try {
            mondayInstance = window.mondaySdk!()
            if (mondayInstance && typeof mondayInstance.init === 'function') mondayInstance.init()
          } catch (_) {}
        }
        resolve(mondayInstance)
      }
      script.onerror = () => resolve(null)
      document.head.appendChild(script)
      return
    }

    console.log('[v0] monday SDK not available - running in standalone mode')
    resolve(null)
  })
}

/** Clear cached Monday context so next getMondayContext() fetches fresh (e.g. after switching board). */
export function clearMondayContextCache(): void {
  contextData = null
}

export async function getMondayContext(): Promise<MondayContext | null> {
  if (contextData) return contextData

  const monday = await initMondaySDK()
  if (!monday) {
    // Return mock context for development
    return {
      user: {
        id: 'dev-user',
        name: 'You',
        email: 'dev@example.com',
        isAdmin: true,
        isGuest: false,
      },
      theme: 'light',
    }
  }

  try {
    const res = await monday.get('context')
    contextData = res.data as MondayContext
    return contextData
  } catch (error) {
    console.error('[v0] Failed to get monday context:', error)
    return null
  }
}

export async function getMondayUser(): Promise<MondayContext['user'] | null> {
  const context = await getMondayContext()
  return context?.user || null
}

export async function getMondayTheme(): Promise<'light' | 'dark'> {
  const context = await getMondayContext()
  return context?.theme || 'light'
}

// Storage helper using monday.com storage when available
export async function getMondayStorage(key: string): Promise<string | null> {
  const monday = await initMondaySDK()
  
  if (monday) {
    try {
      const res = await monday.storage.instance.getItem(key)
      return res.data.value
    } catch (error) {
      console.error('[v0] Monday storage get error:', error)
      return null
    }
  }
  
  // Fallback to localStorage
  if (typeof window !== 'undefined') {
    return localStorage.getItem(key)
  }
  return null
}

export async function setMondayStorage(key: string, value: string): Promise<boolean> {
  const monday = await initMondaySDK()
  
  if (monday) {
    try {
      await monday.storage.instance.setItem(key, value)
      return true
    } catch (error) {
      console.error('[v0] Monday storage set error:', error)
      return false
    }
  }
  
  // Fallback to localStorage
  if (typeof window !== 'undefined') {
    localStorage.setItem(key, value)
    return true
  }
  return false
}

// Listen to monday.com theme changes
export function listenToThemeChanges(callback: (theme: 'light' | 'dark') => void): void {
  initMondaySDK().then(monday => {
    if (monday) {
      monday.listen('context', (res) => {
        const context = res.data as MondayContext
        if (context.theme) {
          callback(context.theme)
        }
      })
    }
  })
}

// Show monday.com notice/confirmation (never throws — safe to call from any component)
export async function showMondayNotice(message: string, type: 'success' | 'error' | 'info' = 'info'): Promise<void> {
  try {
    const monday = await initMondaySDK()
    if (monday) {
      await monday.execute('notice', {
        message,
        type,
        timeout: 5000,
      })
    } else {
      console.log(`[monday notice - ${type}]:`, message)
    }
  } catch (e) {
    console.warn('[monday] showMondayNotice failed:', e)
  }
}

// Show a clickable notice that navigates to a poll (never throws)
export async function showPollLaunchedNotice(pollId: string, pollTitle: string): Promise<void> {
  try {
    const monday = await initMondaySDK()
    if (monday) {
      await monday.execute('notice', {
        message: `Poll launched: "${pollTitle}" - Click to view`,
        type: 'success',
        timeout: 10000,
      })
    } else {
      console.log(`[monday notice - success]: Poll launched: "${pollTitle}" (ID: ${pollId})`)
    }
  } catch (e) {
    console.warn('[monday] showPollLaunchedNotice failed:', e)
  }
}

/** Open external URL safely inside monday.com (or fallback to window.open). Do not use for data: URLs — use in-app overlay for those. */
export async function openExternalUrl(url: string | null | undefined): Promise<void> {
  if (!url) return
  if (/^data:/i.test(url)) return
  try {
    const monday = await initMondaySDK()
    if (monday && typeof monday.execute === 'function') {
      await monday.execute('openUrl', { url })
      return
    }
  } catch (e) {
    console.warn('[monday] openExternalUrl failed, falling back:', e)
  }
  if (typeof window !== 'undefined') {
    try {
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      // ignore
    }
  }
}

/** True if url is a data: URL (e.g. base64 image). Use in-app overlay to display instead of opening in new tab. */
export function isDataUrl(url: string | null | undefined): url is string {
  return Boolean(url && /^data:/i.test(url))
}

// Get poll ID from URL or monday context
export function getPollIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  
  // Check URL search params
  const params = new URLSearchParams(window.location.search)
  const pollId = params.get('pollId')
  if (pollId) return pollId
  
  // Check URL hash
  const hash = window.location.hash
  if (hash.startsWith('#poll-')) {
    return hash.substring(1)
  }
  
  return null
}

// Navigate to a specific poll (updates URL)
export function navigateToPoll(pollId: string): void {
  if (typeof window === 'undefined') return
  
  // Update URL without page reload
  const url = new URL(window.location.href)
  url.searchParams.set('pollId', pollId)
  window.history.pushState({}, '', url.toString())
  
  // Dispatch custom event for the app to handle
  window.dispatchEvent(new CustomEvent('pollNavigate', { detail: { pollId } }))
}

// Clear poll navigation from URL
export function clearPollNavigation(): void {
  if (typeof window === 'undefined') return
  
  const url = new URL(window.location.href)
  url.searchParams.delete('pollId')
  window.history.pushState({}, '', url.toString())
}

/** Build the full poll open URL for emails/notifications, e.g. https://v7a7e5bc11a4e5c17.cdn2.monday.app/?pollId=xxx */
export function getPollOpenUrl(pollId: string): string {
  if (typeof window === 'undefined') return ''
  const base = window.location.origin + (window.location.pathname || '/')
  const sep = base.endsWith('/') ? '' : '/'
  return `${base}${sep}?pollId=${encodeURIComponent(pollId)}`
}

/** Notify all participants of a poll that it is now live.
 *  Looks up group members (by audience) + individual participants from Supabase, then sends each a Monday notification. */
export async function notifyPollParticipants(
  pollId: string,
  cachedPoll?: { question?: string; title?: string; audience?: string } | null
): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    const ctx = await getMondayContext()
    const boardId = ctx?.boardId
    if (boardId == null || String(boardId) === 'local-dev') {
      console.warn('[monday] notifyPollParticipants: no boardId in context, skipping notifications')
      return
    }

    const pollOpenUrl = getPollOpenUrl(pollId)

    // All participants (group members + individual) are stored in poll_participants table at creation time
    const { getParticipantUserIds } = await import('./supabase-polls')
    const participantIds = await getParticipantUserIds(pollId)

    if (participantIds.size === 0) {
      console.warn('[monday] notifyPollParticipants: no participants found in poll_participants table')
      return
    }

    // Get poll title from cache or passed snapshot
    let pollData = cachedPoll
    if (!pollData) {
      const { getPollById } = await import('./poll-store')
      pollData = getPollById(pollId)
    }

    const pollTitle = pollData?.question || pollData?.title || 'Poll'
    const notifyText = `📊 New poll: "${pollTitle}" — your vote is needed!`
    for (const uid of participantIds) {
      await sendMondayNotification(uid, notifyText, boardId, 'Board', pollOpenUrl)
    }
  } catch (e) {
    console.warn('[monday] notifyPollParticipants failed:', e)
  }
}

/** Listen to Monday location changes (fired when user clicks a notification link inside Monday.com).
 *  Calls callback with the pollId if one is found in the location query. */
export function listenToMondayLocation(callback: (pollId: string) => void): void {
  initMondaySDK().then(monday => {
    if (!monday) return
    monday.listen('location', (res) => {
      try {
        const data = res.data as { href?: string; query?: Record<string, string>; search?: string } | null
        if (!data) return
        // Try query object first
        let pollId = data.query?.['pollId'] ?? data.query?.['app[pollId]'] ?? null
        // Fallback: parse search string
        if (!pollId && data.search) {
          const params = new URLSearchParams(data.search)
          pollId = params.get('pollId')
        }
        // Fallback: parse full href
        if (!pollId && data.href) {
          try {
            const url = new URL(data.href)
            pollId = url.searchParams.get('pollId')
          } catch { /* ignore */ }
        }
        if (pollId) callback(pollId)
      } catch (e) {
        console.warn('[monday] listenToMondayLocation parse error:', e)
      }
    })
  }).catch(() => {})
}

// Listen for poll navigation events
export function listenToPollNavigation(callback: (pollId: string) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  
  const handler = (event: CustomEvent<{ pollId: string }>) => {
    callback(event.detail.pollId)
  }
  
  window.addEventListener('pollNavigate', handler as EventListener)
  
  // Return cleanup function
  return () => {
    window.removeEventListener('pollNavigate', handler as EventListener)
  }
}

/** Run a Monday GraphQL query or mutation (e.g. create_notification, board users). */
export async function runMondayGraphQL<T = unknown>(
  query: string,
  variables?: Record<string, unknown>
): Promise<{ data?: T; errors?: unknown[] }> {
  try {
    const monday = await initMondaySDK()
    if (!monday?.api) return {}
    const res = await monday.api(query, { variables })
    return (res?.data as { data?: T; errors?: unknown[] }) ?? {}
  } catch (e) {
    console.warn('[monday] GraphQL failed:', e)
    return {}
  }
}

export type MondayUserForPicker = { id: string; name: string; role?: string }

function parseUsersFromResponse(data: unknown): MondayUserForPicker[] {
  if (!data || typeof data !== 'object') return []
  const obj = data as Record<string, unknown>
  let users = obj.users
  if (!Array.isArray(users) && obj.data && typeof obj.data === 'object') {
    const inner = (obj.data as Record<string, unknown>).users
    if (Array.isArray(inner)) users = inner
  }
  if (!Array.isArray(users)) return []
  return users
    .filter((u): u is { id?: unknown; name?: unknown; account?: { id?: unknown }; kind?: unknown } => u != null && typeof u === 'object')
    .filter((u) => u.id != null)
    .map((u) => ({
      id: String(u.id),
      name: typeof u.name === 'string' ? u.name : 'Unknown',
      role: typeof u.kind === 'string' ? u.kind : undefined,
    }))
}

function dedupeUsers(users: MondayUserForPicker[]): MondayUserForPicker[] {
  const seen = new Set<string>()
  return users.filter((u) => {
    if (seen.has(u.id)) return false
    seen.add(u.id)
    return true
  })
}

/** Clear cached SDK (e.g. to retry after late load). */
export function clearMondaySDKCache(): void {
  mondayInstance = null
}

/** Fetch all account users (admin, member, viewer, guest) + board owners/subscribers for "Add member" picker. */
export async function getBoardUsersForPicker(boardId: string | number): Promise<MondayUserForPicker[]> {
  try {
    let monday = await initMondaySDK()
    if (!monday?.api) {
      mondayInstance = null
      monday = await initMondaySDK()
    }
    if (!monday?.api) {
      console.warn('[monday] getBoardUsersForPicker: no monday.api')
      return []
    }
    const all: MondayUserForPicker[] = []

    // 1) Account users — all roles (admin, member, viewer, guest). users:read scope.
    let usersRaw: unknown
    try {
      const usersRes = await monday.api('query { users(limit: 500) { id name } }', {})
      usersRaw = usersRes?.data
    } catch {
      const fallback = await monday.api('query { users { id name } }', {})
      usersRaw = fallback?.data
    }
    let accountUsers = parseUsersFromResponse(usersRaw)
    if (accountUsers.length === 0 && usersRaw && typeof usersRaw === 'object' && 'data' in (usersRaw as object)) {
      accountUsers = parseUsersFromResponse((usersRaw as Record<string, unknown>).data)
    }
    if (accountUsers.length > 0) {
      all.push(...accountUsers)
    }

    // 2) Board owners + subscribers — include anyone on board not already in account list (boards:read).
    const boardQuery = `
      query BoardUsers($boardIds: [ID!]) {
        boards(ids: $boardIds) {
          id
          owners { id name }
          subscribers { id name }
        }
      }
    `
    const boardRes = await monday.api(boardQuery, { variables: { boardIds: [String(boardId)] } })
    const raw = boardRes?.data as unknown
    const boardData = raw && typeof raw === 'object' && 'boards' in raw
      ? (raw as { boards?: Array<{ owners?: { id: string; name: string }[]; subscribers?: { id: string; name: string }[] }> })
      : null
    const boards = boardData?.boards
    if (Array.isArray(boards) && boards[0]) {
      const b = boards[0]
      const seenIds = new Set(all.map((u) => u.id))
      for (const list of [b.owners ?? [], b.subscribers ?? []]) {
        for (const u of list) {
          if (u?.id && !seenIds.has(String(u.id))) {
            seenIds.add(String(u.id))
            all.push({ id: String(u.id), name: u.name || 'Unknown' })
          }
        }
      }
    }

    return dedupeUsers(all)
  } catch (e) {
    console.warn('[monday] getBoardUsersForPicker failed:', e)
    return []
  }
}

/** Send in-app notification with an optional poll link.
 *  The email will show the text message followed by the poll URL as a clickable "Open Poll" link.
 *  Only works when the app runs inside Monday.com (SDK available). In standalone/local mode, returns false. */
export async function sendMondayNotification(
  userId: string,
  text: string,
  targetBoardId?: string | number,
  targetType: 'Project' | 'Board' = 'Project',
  pollOpenUrl?: string
): Promise<boolean> {
  try {
    const monday = await initMondaySDK()
    if (!monday?.api) return false
    let boardId = targetBoardId
    if (boardId == null || boardId === '') {
      const ctx = await getMondayContext()
      boardId = ctx?.boardId ?? undefined
    }
    if (boardId == null || String(boardId) === 'local-dev') return false
    // Email renders HTML — <a> tag becomes a clickable "Open Poll" link.
    // Bell panel strips HTML tags, so only the plain text part is shown.
    const message = pollOpenUrl
      ? `${text}<hr><a href="${pollOpenUrl}">Open Poll</a>`
      : text
    const mutation = `
      mutation CreateNotification($userId: ID!, $text: String!, $targetId: ID!) {
        create_notification(user_id: $userId, text: $text, target_id: $targetId, target_type: Project) { id }
      }
    `
    const res = await monday.api(mutation, {
      variables: {
        userId: String(userId),
        text: message,
        targetId: String(boardId),
      },
    })
    const data = res?.data as { create_notification?: { id?: string } }
    return Boolean(data?.create_notification?.id)
  } catch (e) {
    console.warn('[monday] sendMondayNotification failed:', e)
    return false
  }
}
