// @ts-nocheck
import { execSync } from 'node:child_process'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

function safeExec(command: string): string {
  try {
    return execSync(command, { encoding: 'utf8' })
  } catch {
    return ''
  }
}

const DB_FALLBACK_SERVER_ID = 'db-local'

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function sqlQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

function parseJSON<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

function getOpenCodeDbPath(): string {
  return safeExec('opencode db path 2>/dev/null').trim()
}

function querySqliteJson(dbPath: string, sql: string): any[] {
  if (!dbPath) return []
  const output = safeExec(
    `sqlite3 -json ${shellQuote(dbPath)} ${shellQuote(sql)} 2>/dev/null`,
  ).trim()
  if (!output) return []
  const data = parseJSON<unknown>(output, [])
  return Array.isArray(data) ? data : []
}

function discoverOpenCodeWorkingDirectories(): string[] {
  const dirs = new Set<string>()
  const processes = safeExec('ps ax -o pid=,command=').split('\n')
  for (const line of processes) {
    const match = line.match(/^\s*(\d+)\s+(.+)$/)
    if (!match) continue
    const pid = Number(match[1])
    const command = match[2] || ''
    if (!Number.isFinite(pid)) continue
    if (!command.includes('opencode')) continue
    if (/\bopencode\b.*\bserve\b/.test(command)) continue

    const cwdLine = safeExec(`lsof -a -p ${pid} -d cwd -Fn 2>/dev/null`)
      .split('\n')
      .find(row => row.startsWith('n'))
    if (!cwdLine) continue
    const cwd = cwdLine.slice(1).trim()
    if (!cwd) continue
    dirs.add(cwd)
  }
  return Array.from(dirs)
}

function listDbFallbackSessions(): any[] {
  const dbPath = getOpenCodeDbPath()
  if (!dbPath) return []

  const openDirs = discoverOpenCodeWorkingDirectories()
  if (openDirs.length === 0) return []

  const inClause = openDirs.map(sqlQuote).join(', ')
  const sql = `
    select
      id,
      parent_id as parentID,
      directory,
      title,
      time_created as timeCreated,
      time_updated as timeUpdated
    from session
    where time_archived is null
      and directory in (${inClause})
    order by time_updated desc
    limit 200
  `
  const rows = querySqliteJson(dbPath, sql)
  const bestByDir = new Map<string, any>()
  for (const row of rows) {
    const dir = typeof row?.directory === 'string' ? row.directory : ''
    if (!dir || bestByDir.has(dir)) continue
    bestByDir.set(dir, {
      id: row.id,
      parentID: row.parentID || undefined,
      directory: row.directory || '',
      title: row.title || '',
      time: {
        created: Number(row.timeCreated) || 0,
        updated: Number(row.timeUpdated) || 0,
      },
      serverID: DB_FALLBACK_SERVER_ID,
    })
  }

  return Array.from(bestByDir.values()).sort((a, b) => getSessionUpdatedAt(b) - getSessionUpdatedAt(a))
}

function listDbSessionMessages(sessionID: string, limit: number): any[] {
  const dbPath = getOpenCodeDbPath()
  if (!dbPath || !sessionID) return []

  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit || 20)))
  const sql = `
    select
      m.id as id,
      m.time_created as timeCreated,
      m.time_updated as timeUpdated,
      m.data as data,
      coalesce((
        select json_group_array(json(p2.data))
        from (
          select data
          from part
          where message_id = m.id
          order by time_created asc
        ) as p2
      ), '[]') as parts
    from (
      select id, time_created, time_updated, data
      from message
      where session_id = ${sqlQuote(sessionID)}
      order by time_created desc
      limit ${safeLimit}
    ) as m
    order by m.time_created asc
  `
  const rows = querySqliteJson(dbPath, sql)
  const out: any[] = []
  for (const row of rows) {
    if (!row?.id) continue
    const msgData = parseJSON<any>(String(row.data || '{}'), {})
    const rawParts = parseJSON<unknown>(String(row.parts || '[]'), [])
    const parts = Array.isArray(rawParts) ? rawParts : []
    const timeFromData = (msgData?.time && typeof msgData.time === 'object') ? msgData.time : {}
    const created = Number(timeFromData?.created ?? row.timeCreated) || Number(row.timeCreated) || 0
    const completedRaw = timeFromData?.completed
    const completed = Number(completedRaw)

    out.push({
      id: row.id,
      info: {
        role: typeof msgData?.role === 'string' ? msgData.role : '',
        time: completedRaw == null || !Number.isFinite(completed)
          ? { created }
          : { created, completed },
      },
      parts,
    })
  }
  return out
}

function inferDbSessionStatus(sessionID: string): Record<string, any> {
  const messages = listDbSessionMessages(sessionID, 8)
  let hasRunningTool = false
  let assistantInProgress = false

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (msg?.info?.role !== 'assistant') continue
    const completed = Number(msg?.info?.time?.completed)
    if (!Number.isFinite(completed) || completed <= 0) {
      assistantInProgress = true
    }
    const parts = Array.isArray(msg?.parts) ? msg.parts : []
    for (let j = parts.length - 1; j >= 0; j--) {
      const part = parts[j]
      if (part?.type !== 'tool') continue
      const status = String(part?.state?.status || '').toLowerCase()
      const isTerminal = status === 'completed'
        || status === 'complete'
        || status === 'done'
        || status === 'failed'
        || status === 'error'
        || status === 'cancelled'
        || status === 'canceled'
        || status === 'stopped'
      if (!isTerminal) {
        hasRunningTool = true
      }
      break
    }
    break
  }

  const busy = hasRunningTool || assistantInProgress
  return {
    status: busy ? 'running' : 'idle',
    busy,
    idle: !busy,
    source: DB_FALLBACK_SERVER_ID,
  }
}

function discoverOpenCodeServers(env: Record<string, string>) {
  const byID = new Map<string, {
    id: string
    pid: number
    port: number
    baseUrl: string
    username: string
    password: string
  }>()

  const processes = safeExec('ps ax -o pid=,command=').split('\n')
  const commandByPid = new Map<number, string>()
  for (const line of processes) {
    const match = line.match(/^\s*(\d+)\s+(.+)$/)
    if (!match) continue
    const pid = Number(match[1])
    if (!Number.isFinite(pid)) continue
    commandByPid.set(pid, match[2])
  }

  const listeningByPid = new Map<number, number[]>()
  const lsof = safeExec('lsof -nP -iTCP -sTCP:LISTEN')
  for (const line of lsof.split('\n')) {
    const match = line.match(/^opencode\s+(\d+).+:(\d+)\s+\(LISTEN\)$/)
    if (!match) continue
    const pid = Number(match[1])
    const port = Number(match[2])
    if (!Number.isFinite(pid) || !Number.isFinite(port)) continue
    const arr = listeningByPid.get(pid) || []
    arr.push(port)
    listeningByPid.set(pid, arr)
  }

  const allPids = new Set<number>([
    ...Array.from(commandByPid.keys()),
    ...Array.from(listeningByPid.keys()),
  ])

  for (const pid of allPids) {
    const command = commandByPid.get(pid) || ''
    if (!command.includes('opencode')) continue

    const envLine = safeExec(`ps eww -p ${pid}`).split('\n').find(row => row.includes(`${pid}`)) || ''
    const username = envLine.match(/OPENCODE_SERVER_USERNAME=([^ ]+)/)?.[1] || 'opencode'
    const password = envLine.match(/OPENCODE_SERVER_PASSWORD=([^ ]+)/)?.[1] || ''

    // Prefer explicit serve port when present (ignore auxiliary ports in that process).
    const explicitPort = command.match(/\bopencode\b.*\bserve\b.*--port\s+(\d+)/)?.[1]
    if (explicitPort) {
      const port = Number(explicitPort)
      if (Number.isFinite(port)) {
        const id = `pid-${pid}-${port}`
        byID.set(id, {
          id,
          pid,
          port,
          baseUrl: `http://127.0.0.1:${port}`,
          username,
          password,
        })
      }
      continue
    }

    // For non-serve opencode processes, use discovered listening ports.
    for (const port of listeningByPid.get(pid) || []) {
      const id = `pid-${pid}-${port}`
      byID.set(id, {
        id,
        pid,
        port,
        baseUrl: `http://127.0.0.1:${port}`,
        username,
        password,
      })
    }
  }

  // Optional explicit server override remains supported.
  if (env.OPENCODE_URL) {
    byID.set('env', {
      id: 'env',
      pid: -1,
      port: -1,
      baseUrl: env.OPENCODE_URL,
      username: env.OPENCODE_SERVER_USERNAME || 'opencode',
      password: env.OPENCODE_SERVER_PASSWORD || '',
    })
  }

  return Array.from(byID.values()).sort((a, b) => b.pid - a.pid)
}

function encodeSessionID(_serverID: string, sessionID: string): string {
  return `sid::${sessionID}`
}

function decodeSessionID(encodedID: string): { serverID: string; sessionID: string } | null {
  if (encodedID.startsWith('sid::')) {
    return {
      serverID: '',
      sessionID: encodedID.slice(5),
    }
  }

  // Backward-compat for older ids: serverID::sessionID
  const sep = encodedID.indexOf('::')
  if (sep <= 0) return null
  return {
    serverID: encodedID.slice(0, sep),
    sessionID: encodedID.slice(sep + 2),
  }
}

function withAuthHeaders(server: { username: string; password: string }, headers: HeadersInit = {}): Headers {
  const h = new Headers(headers)
  if (server.password) {
    const token = Buffer.from(`${server.username}:${server.password}`).toString('base64')
    h.set('Authorization', `Basic ${token}`)
  }
  return h
}

async function fetchFromServer(
  server: { baseUrl: string; username: string; password: string },
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(`${server.baseUrl}${path}`, {
    ...init,
    headers: withAuthHeaders(server, init.headers),
    signal: init.signal || AbortSignal.timeout(8000),
  })
}

function toSessionArray(data: unknown): any[] {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') return Object.values(data as Record<string, unknown>)
  return []
}

function toScopedEvent(
  sourceServerID: string,
  event: Record<string, any>,
  ownerByRawSessionID: Map<string, string>,
): Record<string, any> {
  const props = { ...(event.properties || {}) }
  const rawSessionID = typeof props.sessionID === 'string' ? props.sessionID : null
  let canonicalServerID = sourceServerID
  if (rawSessionID) {
    const owner = ownerByRawSessionID.get(rawSessionID)
    if (owner) {
      canonicalServerID = owner
    } else {
      ownerByRawSessionID.set(rawSessionID, sourceServerID)
      canonicalServerID = sourceServerID
    }
    props.sessionID = encodeSessionID(canonicalServerID, rawSessionID)
  }
  if (props.session && typeof props.session === 'object') {
    props.session = { ...props.session }
    if (typeof props.session.id === 'string') {
      props.session.id = encodeSessionID(canonicalServerID, props.session.id)
    }
    if (typeof props.session.parentID === 'string') {
      props.session.parentID = encodeSessionID(canonicalServerID, props.session.parentID)
    }
  }
  props.serverID = canonicalServerID
  props.sourceServerID = sourceServerID
  return { ...event, properties: props }
}

async function listSessionsForServer(server: {
  id: string
  baseUrl: string
  username: string
  password: string
}) {
  try {
    const upstream = await fetchFromServer(server, '/session')
    if (!upstream.ok) return []
    const payload = await upstream.json()
    return toSessionArray(payload)
  } catch {
    return []
  }
}

function getSessionUpdatedAt(session: any): number {
  const raw = session?.time?.updated ?? session?.time?.created ?? 0
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : 0
}

function chooseBestServerForSession(
  rawSessionID: string,
  servers: Array<{ id: string }>,
  sessionsByServer: Map<string, any[]>,
  preferredServerID = '',
): string | null {
  let bestServerID: string | null = null
  let bestUpdated = -1

  for (const srv of servers) {
    const list = sessionsByServer.get(srv.id) || []
    const match = list.find((item: any) => item?.id === rawSessionID)
    if (!match) continue

    const updated = getSessionUpdatedAt(match)
    if (updated > bestUpdated) {
      bestUpdated = updated
      bestServerID = srv.id
    } else if (updated === bestUpdated && srv.id === preferredServerID) {
      bestServerID = srv.id
    }
  }

  if (bestServerID) return bestServerID
  if (preferredServerID && servers.some(s => s.id === preferredServerID)) return preferredServerID
  return null
}

function opencodeAggregatorPlugin(env: Record<string, string>) {
  return {
    name: 'opencode-aggregator',
    configureServer(server: any) {
      server.middlewares.use('/api/_opencode', async (req: any, res: any, next: any) => {
        const requestUrl = new URL(req.url || '/', 'http://localhost')
        const pathname = requestUrl.pathname
        const servers = discoverOpenCodeServers(env)
        const byID = new Map(servers.map(s => [s.id, s]))

        if (pathname === '/servers') {
          const dbSessions = listDbFallbackSessions()
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(servers.map(s => ({
            id: s.id,
            pid: s.pid,
            port: s.port,
            baseUrl: s.baseUrl,
            hasAuth: Boolean(s.password),
          })).concat({
            id: DB_FALLBACK_SERVER_ID,
            pid: -1,
            port: -1,
            baseUrl: 'sqlite',
            hasAuth: false,
            isFallback: true,
            sessions: dbSessions.length,
          })))
          return
        }

        if (pathname === '/session') {
          const dbSessions = listDbFallbackSessions()
          const aggregated: any[] = []
          const sessionsByServer = new Map<string, any[]>()
          await Promise.all(servers.map(async (srv) => {
            sessionsByServer.set(srv.id, await listSessionsForServer(srv))
          }))
          const bestByRawID = new Map<string, { serverID: string; session: any; updated: number }>()

          for (const srv of servers) {
            const list = sessionsByServer.get(srv.id) || []
            for (const item of list) {
              if (!item || typeof item !== 'object') continue
              const rawID = (item as any).id
              if (typeof rawID !== 'string') continue

              const updated = getSessionUpdatedAt(item)
              const existing = bestByRawID.get(rawID)
              if (!existing || updated > existing.updated) {
                bestByRawID.set(rawID, {
                  serverID: srv.id,
                  session: item,
                  updated,
                })
              }
            }
          }

          for (const item of dbSessions) {
            if (!item || typeof item !== 'object') continue
            const rawID = (item as any).id
            if (typeof rawID !== 'string') continue

            const updated = getSessionUpdatedAt(item)
            const existing = bestByRawID.get(rawID)
            if (!existing || updated > existing.updated) {
              bestByRawID.set(rawID, {
                serverID: DB_FALLBACK_SERVER_ID,
                session: item,
                updated,
              })
            }
          }

          for (const [rawID, chosen] of bestByRawID.entries()) {
            const session: any = { ...chosen.session }
            session.id = encodeSessionID(chosen.serverID, rawID)
            if (typeof session.parentID === 'string') {
              session.parentID = encodeSessionID(chosen.serverID, session.parentID)
            }
            session.serverID = chosen.serverID
            aggregated.push(session)
          }

          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(aggregated))
          return
        }

        const statusMatch = pathname.match(/^\/session\/([^/]+)\/status$/)
        if (statusMatch) {
          const decoded = decodeSessionID(decodeURIComponent(statusMatch[1]))
          if (!decoded) {
            res.statusCode = 400
            res.end('Invalid session id')
            return
          }

          const sessionsByServer = new Map<string, any[]>()
          await Promise.all(servers.map(async (s) => {
            sessionsByServer.set(s.id, await listSessionsForServer(s))
          }))
          const dbSessions = listDbFallbackSessions()
          const dbSessionIDs = new Set<string>(
            dbSessions
              .map((s: any) => s?.id)
              .filter((id: any) => typeof id === 'string'),
          )
          const resolvedServerID = chooseBestServerForSession(
            decoded.sessionID,
            servers,
            sessionsByServer,
            decoded.serverID,
          )
          const srv = resolvedServerID ? byID.get(resolvedServerID) : null
          if (!srv) {
            if (dbSessionIDs.has(decoded.sessionID)) {
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(inferDbSessionStatus(decoded.sessionID)))
              return
            }
            res.statusCode = 404
            res.end('Unknown session')
            return
          }

          try {
            const upstream = await fetchFromServer(srv, `/session/${encodeURIComponent(decoded.sessionID)}/status`)
            res.statusCode = upstream.status
            const contentType = upstream.headers.get('content-type')
            if (contentType) res.setHeader('Content-Type', contentType)
            const body = await upstream.text()
            res.end(body)
            return
          } catch {
            res.statusCode = 502
            res.end('Upstream error')
            return
          }
        }

        const messageMatch = pathname.match(/^\/session\/([^/]+)\/message$/)
        if (messageMatch) {
          const decoded = decodeSessionID(decodeURIComponent(messageMatch[1]))
          if (!decoded) {
            res.statusCode = 400
            res.end('Invalid session id')
            return
          }

          const sessionsByServer = new Map<string, any[]>()
          await Promise.all(servers.map(async (s) => {
            sessionsByServer.set(s.id, await listSessionsForServer(s))
          }))
          const dbSessions = listDbFallbackSessions()
          const dbSessionIDs = new Set<string>(
            dbSessions
              .map((s: any) => s?.id)
              .filter((id: any) => typeof id === 'string'),
          )
          const resolvedServerID = chooseBestServerForSession(
            decoded.sessionID,
            servers,
            sessionsByServer,
            decoded.serverID,
          )
          const srv = resolvedServerID ? byID.get(resolvedServerID) : null
          if (!srv) {
            if (dbSessionIDs.has(decoded.sessionID)) {
              const limit = Number(requestUrl.searchParams.get('limit') || '20')
              const messages = listDbSessionMessages(decoded.sessionID, limit)
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(messages))
              return
            }
            res.statusCode = 404
            res.end('Unknown session')
            return
          }

          try {
            const search = requestUrl.search || ''
            const upstream = await fetchFromServer(
              srv,
              `/session/${encodeURIComponent(decoded.sessionID)}/message${search}`,
            )
            res.statusCode = upstream.status
            const contentType = upstream.headers.get('content-type')
            if (contentType) res.setHeader('Content-Type', contentType)
            const body = await upstream.text()
            res.end(body)
            return
          } catch {
            res.statusCode = 502
            res.end('Upstream error')
            return
          }
        }

        if (pathname === '/event') {
          res.statusCode = 200
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache, no-transform')
          res.setHeader('Connection', 'keep-alive')
          res.write(': connected\n\n')
          const heartbeat = setInterval(() => {
            if (!res.writableEnded) res.write(': ping\n\n')
          }, 15000)

          const controller = new AbortController()
          const writeEvent = (data: Record<string, any>) => {
            res.write(`data: ${JSON.stringify(data)}\n\n`)
          }
          const ownerByRawSessionID = new Map<string, string>()
          const ownerUpdatedAt = new Map<string, number>()
          const sessionsByServer = new Map<string, any[]>()
          await Promise.all(servers.map(async (srv) => {
            sessionsByServer.set(srv.id, await listSessionsForServer(srv))
          }))
          for (const srv of servers) {
            const sessions = sessionsByServer.get(srv.id) || []
            for (const item of sessions) {
              if (!item || typeof item !== 'object') continue
              const rawID = (item as any).id
              if (typeof rawID !== 'string') continue
              const updated = getSessionUpdatedAt(item)
              const prev = ownerUpdatedAt.get(rawID)
              if (prev == null || updated > prev) {
                ownerByRawSessionID.set(rawID, srv.id)
                ownerUpdatedAt.set(rawID, updated)
              }
            }
          }

          req.on('close', () => {
            controller.abort()
            clearInterval(heartbeat)
            if (!res.writableEnded) res.end()
          })

          if (servers.length === 0) {
            return
          }

          const streamServer = async (srv: any) => {
            try {
              const upstream = await fetchFromServer(srv, '/event', { signal: controller.signal })
              if (!upstream.ok || !upstream.body) return

              const reader = upstream.body.getReader()
              const decoder = new TextDecoder()
              let buffer = ''

              while (true) {
                const { done, value } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                buffer = buffer.replace(/\r\n/g, '\n')

                let splitAt = buffer.indexOf('\n\n')
                while (splitAt >= 0) {
                  const frame = buffer.slice(0, splitAt)
                  buffer = buffer.slice(splitAt + 2)
                  splitAt = buffer.indexOf('\n\n')

                  for (const rawLine of frame.split('\n')) {
                    const line = rawLine.trimEnd()
                    if (!line.startsWith('data:')) continue
                    const payload = line.slice(5).trim()
                    if (!payload) continue
                    try {
                      const parsed = JSON.parse(payload)
                      writeEvent(toScopedEvent(srv.id, parsed, ownerByRawSessionID))
                    } catch {
                      // Ignore malformed event payloads.
                    }
                  }
                }
              }
            } catch {
              // Ignore server stream failures; other streams continue.
            }
          }

          Promise.all(servers.map(streamServer)).catch(() => {})
          return
        }

        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  return {
    plugins: [react(), opencodeAggregatorPlugin(env)],
  }
})
