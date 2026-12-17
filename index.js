/**
 * Workspace board — host half.
 *
 * Owns one global todo-and-notes board shared by every workspace and session,
 * serves it to the floating client window, and registers the workspace_board
 * agent tool so any agent can read or update the same shared list.
 *
 * Data lives in DSH's own data directory, not inside the installed package:
 * `<DSH_HOME>/data/dsh-todo/workspace-board.json` (and the separate
 * `workspace-board.window.json` for the floating window geometry). Entries
 * keep an origin workspace so the user can see where a todo or note was
 * recorded. Uninstalling or disabling the plugin leaves that data in place.
 */
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

function resolveDataDir() {
  const configured = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  const dshHome = configured ? path.resolve(configured) : path.join(os.homedir(), '.dsh')
  return path.join(dshHome, 'data', 'dsh-todo')
}

const DATA_DIR = resolveDataDir()
const DATA_FILE = path.join(DATA_DIR, 'workspace-board.json')
const WINDOW_FILE = path.join(DATA_DIR, 'workspace-board.window.json')
const ROUTE_PREFIX = '/workspace-board/api'
const MAX_BODY_BYTES = 64 * 1024
const MAX_TEXT = 2000
const MAX_TODOS = 200
const MAX_NOTES = 200
const STORE_VERSION = 2

export const name = 'dsh-todo'
export const inject = ['webServer', 'tools', 'sessions']

/* ------------------------------------------------------------------ *
 * Store
 * ------------------------------------------------------------------ */

let store = null
let ensurePromise = null
let mutationQueue = Promise.resolve()

function emptyStore() {
  return { version: STORE_VERSION, todos: [], notes: [], updatedAt: null }
}

function nowIso() {
  return new Date().toISOString()
}

function messageOf(error) {
  return String((error && error.message) || error || 'unknown error')
}

function badRequest(message, status) {
  const error = new Error(message)
  error.status = status || 400
  return error
}

function sanitizeString(value, limit) {
  if (typeof value !== 'string') return ''
  return value.replace(/\r\n/g, '\n').trim().slice(0, limit)
}

function normalizeOrigin(raw) {
  if (!raw || typeof raw !== 'object') return null
  let originPath = sanitizeString(raw.path, 4096)
  let name = sanitizeString(raw.name, 260)
  if (originPath) {
    try {
      originPath = path.resolve(originPath)
    } catch {
      originPath = ''
    }
  }
  if (!name && originPath) name = path.basename(originPath) || originPath
  if (!originPath && !name) return null
  return { path: originPath, name: name || originPath }
}

function cloneOrigin(origin) {
  return origin ? { path: origin.path, name: origin.name } : null
}

function originFromWorkspace(workspace) {
  return workspace ? { path: workspace.path, name: workspace.name } : null
}

function sanitizeTodo(raw, fallbackOrigin) {
  if (!raw || typeof raw !== 'object') return null
  const id = sanitizeString(raw.id, 80)
  const text = sanitizeString(raw.text, MAX_TEXT)
  if (!id || !text) return null
  const todo = {
    id,
    text,
    done: raw.done === true,
    createdAt: sanitizeString(raw.createdAt, 40) || nowIso(),
    doneAt: null,
    origin: normalizeOrigin(raw.origin) || normalizeOrigin(fallbackOrigin),
  }
  const doneAt = sanitizeString(raw.doneAt, 40)
  if (todo.done && doneAt) todo.doneAt = doneAt
  return todo
}

function sanitizeNote(raw, fallbackOrigin) {
  if (!raw || typeof raw !== 'object') return null
  const id = sanitizeString(raw.id, 80)
  const text = sanitizeString(raw.text, MAX_TEXT)
  if (!id || !text) return null
  return {
    id,
    text,
    createdAt: sanitizeString(raw.createdAt, 40) || nowIso(),
    origin: normalizeOrigin(raw.origin) || normalizeOrigin(fallbackOrigin),
  }
}

function chronological(a, b) {
  const left = String(a.createdAt || '')
  const right = String(b.createdAt || '')
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

function normalizeGlobalStore(parsed) {
  const todos = []
  for (const raw of Array.isArray(parsed.todos) ? parsed.todos : []) {
    const todo = sanitizeTodo(raw)
    if (todo) todos.push(todo)
  }
  const notes = []
  for (const raw of Array.isArray(parsed.notes) ? parsed.notes : []) {
    const note = sanitizeNote(raw)
    if (note) notes.push(note)
  }
  return {
    version: STORE_VERSION,
    todos: todos.slice(-MAX_TODOS),
    notes: notes.slice(-MAX_NOTES),
    updatedAt: sanitizeString(parsed.updatedAt, 40) || null,
  }
}

/**
 * Version 1 stored a separate board under every workspace path. Fold every
 * board into the new global list, keeping each entry's workspace as its origin.
 */
function migrateWorkspaceBoards(parsed) {
  const todos = []
  const notes = []
  let updatedAt = null
  const boards = parsed && parsed.boards && typeof parsed.boards === 'object' ? parsed.boards : {}
  for (const [key, raw] of Object.entries(boards)) {
    if (!raw || typeof raw !== 'object') continue
    const fallbackPath = sanitizeString(raw.path, 4096) || key
    const origin = normalizeOrigin({ path: fallbackPath })
    for (const rawTodo of Array.isArray(raw.todos) ? raw.todos : []) {
      const todo = sanitizeTodo(rawTodo, origin)
      if (todo) todos.push(todo)
    }
    for (const rawNote of Array.isArray(raw.notes) ? raw.notes : []) {
      const note = sanitizeNote(rawNote, origin)
      if (note) notes.push(note)
    }
    const stamp = sanitizeString(raw.updatedAt, 40)
    if (stamp && (!updatedAt || stamp > updatedAt)) updatedAt = stamp
  }
  todos.sort(chronological)
  notes.sort(chronological)
  return {
    version: STORE_VERSION,
    todos: todos.slice(-MAX_TODOS),
    notes: notes.slice(-MAX_NOTES),
    updatedAt,
  }
}

async function readStoreFile() {
  let text
  try {
    text = await fs.readFile(DATA_FILE, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return { store: emptyStore(), migrated: false }
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    // Keep the unreadable file for inspection instead of silently deleting it.
    await fs.rename(DATA_FILE, DATA_FILE + '.broken-' + Date.now()).catch(() => {})
    return { store: emptyStore(), migrated: false }
  }
  if (parsed && typeof parsed === 'object' && (Array.isArray(parsed.todos) || Array.isArray(parsed.notes))) {
    return { store: normalizeGlobalStore(parsed), migrated: parsed.version !== STORE_VERSION }
  }
  if (parsed && typeof parsed === 'object' && parsed.boards && typeof parsed.boards === 'object') {
    return { store: migrateWorkspaceBoards(parsed), migrated: true }
  }
  return { store: emptyStore(), migrated: true }
}

async function persistStore(snapshot) {
  const text = JSON.stringify(snapshot, null, 2) + '\n'
  const temp = DATA_FILE + '.tmp'
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.writeFile(temp, text, 'utf8')
  await fs.rename(temp, DATA_FILE)
}

async function ensureStore() {
  if (store) return store
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const loaded = await readStoreFile()
      store = loaded.store
      if (loaded.migrated) {
        try {
          await persistStore(store)
        } catch {
          // Keep the migrated data in memory; the next start will retry the write.
        }
      }
      return store
    })().finally(() => {
      ensurePromise = null
    })
  }
  return ensurePromise
}

function cloneStore(source) {
  return {
    version: STORE_VERSION,
    todos: source.todos.map((todo) => ({ ...todo, origin: cloneOrigin(todo.origin) })),
    notes: source.notes.map((note) => ({ ...note, origin: cloneOrigin(note.origin) })),
    updatedAt: source.updatedAt || null,
  }
}

/* ------------------------------------------------------------------ *
 * Board model
 * ------------------------------------------------------------------ */

function workspaceOf(cwd) {
  const resolved = path.resolve(cwd)
  return {
    key: resolved.replace(/\\/g, '/').toLowerCase(),
    path: resolved,
    name: path.basename(resolved) || resolved,
  }
}

function statsOf(board) {
  const todos = Array.isArray(board.todos) ? board.todos : []
  const notes = Array.isArray(board.notes) ? board.notes : []
  const todoDone = todos.filter((todo) => todo.done === true).length
  return { todoTotal: todos.length, todoDone, todoOpen: todos.length - todoDone, noteTotal: notes.length }
}

function payloadOf(workspace) {
  const current = store || emptyStore()
  return {
    ok: true,
    scope: 'global',
    workspace: workspace || null,
    board: {
      todos: current.todos.map((todo) => ({ ...todo, origin: cloneOrigin(todo.origin) })),
      notes: current.notes.map((note) => ({ ...note, origin: cloneOrigin(note.origin) })),
      updatedAt: current.updatedAt || null,
    },
    stats: statsOf(current),
  }
}

function newEntryId(prefix, entries) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const id = prefix + '-' + randomUUID().slice(0, 8)
    if (!entries.some((entry) => entry.id === id)) return id
  }
  return prefix + '-' + randomUUID()
}

function applyAction(draft, input, origin) {
  const action = sanitizeString(input && input.action, 40)
  const stamp = nowIso()

  if (action === 'add_todo') {
    const text = sanitizeString(input && input.text, MAX_TEXT)
    if (!text) throw badRequest('text is required for add_todo')
    if (draft.todos.length >= MAX_TODOS) throw badRequest('the shared board already holds ' + MAX_TODOS + ' todos')
    const todo = {
      id: newEntryId('t', draft.todos),
      text,
      done: false,
      createdAt: stamp,
      doneAt: null,
      origin: cloneOrigin(origin),
    }
    draft.todos.push(todo)
    return { action, message: 'added todo ' + todo.id }
  }

  if (action === 'add_note') {
    const text = sanitizeString(input && input.text, MAX_TEXT)
    if (!text) throw badRequest('text is required for add_note')
    if (draft.notes.length >= MAX_NOTES) throw badRequest('the shared board already holds ' + MAX_NOTES + ' notes')
    const note = {
      id: newEntryId('n', draft.notes),
      text,
      createdAt: stamp,
      origin: cloneOrigin(origin),
    }
    draft.notes.push(note)
    return { action, message: 'added note ' + note.id }
  }

  if (action === 'update_entry') {
    const id = sanitizeString(input && input.id, 80)
    if (!id) throw badRequest('id is required for update_entry')
    const text = sanitizeString(input && input.text, MAX_TEXT)
    if (!text) throw badRequest('text is required for update_entry')
    const todo = draft.todos.find((entry) => entry.id === id)
    if (todo) {
      todo.text = text
      return { action, message: 'edited todo ' + id }
    }
    const note = draft.notes.find((entry) => entry.id === id)
    if (note) {
      note.text = text
      return { action, message: 'edited note ' + id }
    }
    throw badRequest('no todo or note with id ' + id, 404)
  }

  if (action === 'set_todo_done') {
    const id = sanitizeString(input && input.id, 80)
    if (!id) throw badRequest('id is required for set_todo_done')
    const todo = draft.todos.find((entry) => entry.id === id)
    if (!todo) throw badRequest('no todo with id ' + id, 404)
    if (typeof input.done !== 'boolean') throw badRequest('done must be a boolean for set_todo_done')
    todo.done = input.done
    todo.doneAt = todo.done ? stamp : null
    return { action, message: (todo.done ? 'completed' : 'reopened') + ' todo ' + id }
  }

  if (action === 'remove') {
    const id = sanitizeString(input && input.id, 80)
    if (!id) throw badRequest('id is required for remove')
    const todoIndex = draft.todos.findIndex((entry) => entry.id === id)
    if (todoIndex >= 0) {
      draft.todos.splice(todoIndex, 1)
      return { action, message: 'removed todo ' + id }
    }
    const noteIndex = draft.notes.findIndex((entry) => entry.id === id)
    if (noteIndex >= 0) {
      draft.notes.splice(noteIndex, 1)
      return { action, message: 'removed note ' + id }
    }
    throw badRequest('no todo or note with id ' + id, 404)
  }

  throw badRequest('unsupported action ' + (action || '(empty)'))
}

function mutateStore(workspace, input) {
  const run = async () => {
    const current = await ensureStore()
    const draft = cloneStore(current)
    const outcome = applyAction(draft, input, originFromWorkspace(workspace))
    draft.updatedAt = nowIso()
    await persistStore(draft)
    store = draft
    return { ...payloadOf(workspace), action: outcome.action, message: outcome.message }
  }
  const result = mutationQueue.then(run, run)
  mutationQueue = result.then(() => undefined, () => undefined)
  return result
}

/* ------------------------------------------------------------------ *
 * Window placement (client-only UI state)
 * ------------------------------------------------------------------ */

let windowState = null
let windowStatePromise = null
let windowSaveQueue = Promise.resolve()

function emptyWindowState() {
  return { version: 1, window: null, updatedAt: null }
}

function sanitizeWindowGeometry(raw) {
  if (!raw || typeof raw !== 'object') return null
  const numbers = [raw.x, raw.y, raw.w, raw.h]
  if (numbers.some((value) => typeof value !== 'number' || !Number.isFinite(value))) return null
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
  return {
    x: clamp(Math.round(numbers[0]), 0, 100000),
    y: clamp(Math.round(numbers[1]), 0, 100000),
    w: clamp(Math.round(numbers[2]), 240, 2000),
    h: clamp(Math.round(numbers[3]), 240, 4000),
  }
}

async function readWindowFile() {
  let text
  try {
    text = await fs.readFile(WINDOW_FILE, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return emptyWindowState()
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    await fs.rename(WINDOW_FILE, WINDOW_FILE + '.broken-' + Date.now()).catch(() => {})
    return emptyWindowState()
  }
  const geometry = sanitizeWindowGeometry(parsed && parsed.window)
  return {
    version: 1,
    window: geometry,
    updatedAt: geometry && typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
  }
}

async function persistWindowState(snapshot) {
  const text = JSON.stringify(snapshot, null, 2) + '\n'
  const temp = WINDOW_FILE + '.tmp'
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.writeFile(temp, text, 'utf8')
  await fs.rename(temp, WINDOW_FILE)
}

async function ensureWindowState() {
  if (windowState) return windowState
  if (!windowStatePromise) {
    windowStatePromise = (async () => {
      const loaded = await readWindowFile()
      if (!windowState) windowState = loaded
      return windowState
    })().finally(() => {
      windowStatePromise = null
    })
  }
  return windowStatePromise
}

function windowPayloadOf(state) {
  return {
    ok: true,
    window: state.window ? { ...state.window } : null,
    updatedAt: state.updatedAt || null,
  }
}

function saveWindowGeometry(input) {
  const geometry = sanitizeWindowGeometry(input)
  const run = async () => {
    if (!geometry) throw badRequest('window must have finite numeric x, y, w and h')
    await ensureWindowState()
    const next = { version: 1, window: geometry, updatedAt: nowIso() }
    await persistWindowState(next)
    windowState = next
    return next
  }
  const result = windowSaveQueue.then(run, run)
  windowSaveQueue = result.then(() => undefined, () => undefined)
  return result
}

/* ------------------------------------------------------------------ *
 * Workspace resolution
 * ------------------------------------------------------------------ */

function absolutePath(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    return path.isAbsolute(trimmed) ? path.resolve(trimmed) : null
  } catch {
    return null
  }
}

function cwdOfSession(ctx, session) {
  if (!session) return null
  let workingDirectory = null
  try {
    workingDirectory = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : ctx.workingDirectory || null
  } catch {
    workingDirectory = null
  }
  if (workingDirectory && typeof workingDirectory.get === 'function') {
    try {
      const value = absolutePath(workingDirectory.get(session))
      if (value) return value
    } catch {
      // fall through to the session record below
    }
  }
  const direct = absolutePath(session.cwd)
  if (direct) return direct
  const header = session.header
  const fromHeader = absolutePath(header && header.cwd)
  if (fromHeader) return fromHeader
  return null
}

function resolveSessionCwd(ctx, sessionId) {
  if (!sessionId) return null
  try {
    const session = ctx.sessions.get(String(sessionId))
    return cwdOfSession(ctx, session)
  } catch {
    return null
  }
}

function resolveWorkspace(ctx, sessionId, cwdValue) {
  const cwd = absolutePath(cwdValue) || resolveSessionCwd(ctx, sessionId)
  return cwd ? workspaceOf(cwd) : null
}

function sessionIdOf(agent) {
  const session = agent && agent.session
  return session && typeof session.id === 'string' ? session.id : null
}

/* ------------------------------------------------------------------ *
 * HTTP transport
 * ------------------------------------------------------------------ */

function isTrustedRequest(req) {
  const site = req.headers['sec-fetch-site']
  if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') return false
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin.length > 0) {
    let originHost
    try {
      originHost = new URL(origin).host
    } catch {
      return false
    }
    return originHost === req.headers.host
  }
  return true
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('body exceeds ' + MAX_BODY_BYTES + ' bytes')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function sendJson(res, req, status, body) {
  const text = JSON.stringify(body) + '\n'
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': String(Buffer.byteLength(text)),
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  res.end(text)
}

function sendText(res, req, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  res.end(text)
}

export function createHandler(ctx) {
  return async (req, res) => {
    let url
    try {
      url = new URL(req.url || '/', 'http://workspace-board.internal')
    } catch {
      sendText(res, req, 400, 'bad request')
      return
    }
    const method = String(req.method || 'GET').toUpperCase()
    try {
      const isBoardRoute = url.pathname === ROUTE_PREFIX + '/board'
      const isWindowRoute = url.pathname === ROUTE_PREFIX + '/window'
      if (!isBoardRoute && !isWindowRoute) {
        sendText(res, req, 404, 'not found')
        return
      }
      if (!isTrustedRequest(req)) {
        sendText(res, req, 403, 'forbidden')
        return
      }
      if (isWindowRoute) {
        if (method === 'GET' || method === 'HEAD') {
          const state = await ensureWindowState()
          sendJson(res, req, 200, windowPayloadOf(state))
          return
        }
        if (method === 'POST') {
          const contentType = String(req.headers['content-type'] || '')
          if (!contentType.toLowerCase().includes('application/json')) {
            sendText(res, req, 415, 'application/json required')
            return
          }
          let body
          try {
            body = await readJsonBody(req)
          } catch (error) {
            sendJson(res, req, 400, { ok: false, error: messageOf(error) })
            return
          }
          try {
            const state = await saveWindowGeometry(body && body.window)
            sendJson(res, req, 200, windowPayloadOf(state))
          } catch (error) {
            sendJson(res, req, (error && error.status) || 500, { ok: false, error: messageOf(error) })
          }
          return
        }
        res.writeHead(405, { allow: 'GET, HEAD, POST', 'content-type': 'text/plain; charset=utf-8' })
        res.end('method not allowed')
        return
      }
      if (method === 'GET' || method === 'HEAD') {
        await ensureStore()
        const workspace = resolveWorkspace(ctx, url.searchParams.get('session'), url.searchParams.get('cwd'))
        sendJson(res, req, 200, payloadOf(workspace))
        return
      }
      if (method === 'POST') {
        const contentType = String(req.headers['content-type'] || '')
        if (!contentType.toLowerCase().includes('application/json')) {
          sendText(res, req, 415, 'application/json required')
          return
        }
        let body
        try {
          body = await readJsonBody(req)
        } catch (error) {
          sendJson(res, req, 400, { ok: false, error: messageOf(error) })
          return
        }
        const workspace = resolveWorkspace(
          ctx,
          body && body.session ? body.session : url.searchParams.get('session'),
          body && body.cwd ? body.cwd : url.searchParams.get('cwd'),
        )
        try {
          const result = await mutateStore(workspace, body)
          sendJson(res, req, 200, result)
        } catch (error) {
          sendJson(res, req, (error && error.status) || 500, { ok: false, error: messageOf(error) })
        }
        return
      }
      res.writeHead(405, { allow: 'GET, HEAD, POST', 'content-type': 'text/plain; charset=utf-8' })
      res.end('method not allowed')
    } catch (error) {
      if (!res.headersSent) sendJson(res, req, 500, { ok: false, error: messageOf(error) })
      else res.end()
    }
  }
}

/* ------------------------------------------------------------------ *
 * Agent tool
 * ------------------------------------------------------------------ */

const TOOL_NAME = 'workspace_board'

function originLabel(origin) {
  if (!origin) return '未标记来源'
  return origin.name || origin.path || '未标记来源'
}

function formatBoard(data, prefix) {
  const workspace = data.workspace || null
  const { board, stats } = data
  const lines = []
  if (prefix) lines.push(prefix)
  lines.push('全局共享待办记事（所有工作区共用同一份清单）')
  lines.push(
    workspace
      ? '当前会话工作区：' + workspace.path
      : '当前会话未绑定工作区（仍可读写全局清单；新条目来源未标记）',
  )
  lines.push('待办 ' + stats.todoTotal + ' 条（未完成 ' + stats.todoOpen + '，已完成 ' + stats.todoDone + '）；记事 ' + stats.noteTotal + ' 条')
  lines.push('待办：')
  if (!board.todos.length) {
    lines.push('（无）')
  } else {
    for (const todo of board.todos.slice(0, 80)) {
      lines.push(
        '- [' + (todo.done ? 'x' : ' ') + '] ' + todo.id + '  ' + todo.text.replace(/\n/g, ' ')
        + '  （来源：' + originLabel(todo.origin) + '）',
      )
    }
    if (board.todos.length > 80) lines.push('… 另有 ' + (board.todos.length - 80) + ' 条待办未列出')
  }
  lines.push('记事：')
  if (!board.notes.length) {
    lines.push('（无）')
  } else {
    for (const note of board.notes.slice(0, 80)) {
      lines.push(
        '- ' + note.id + '  ' + note.text.replace(/\n/g, ' ')
        + '  （来源：' + originLabel(note.origin) + '）',
      )
    }
    if (board.notes.length > 80) lines.push('… 另有 ' + (board.notes.length - 80) + ' 条记事未列出')
  }
  lines.push('用户在小窗中看到同一份全局清单；勾选完成的状态以界面为准。')
  return lines.join('\n')
}

export function createBoardTool(ctx) {
  return {
    name: TOOL_NAME,
    description:
      'Read and update the global todo-and-notes board shared by every workspace and session. '
      + 'It is one list for all workspaces, shown live in the floating window, and entries keep the workspace they came from. '
      + 'Use action=list first to see the whole shared board and avoid duplicate or conflicting entries. '
      + 'Use add_todo or add_note to record something new (the new entry is tagged with the current workspace); '
      + 'update_entry to replace the text of an existing todo or note without changing its state or origin; '
      + 'set_todo_done to tick or untick a todo; remove to delete one todo or note. '
      + 'Entries from other workspaces are part of the same shared list; only change or remove them when the user asks. '
      + 'Every entry keeps the id returned by list so later calls can address it.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'add_todo', 'add_note', 'update_entry', 'set_todo_done', 'remove'],
          description:
            'list returns the whole shared board; add_todo appends a todo; add_note appends a note; '
            + 'update_entry replaces the text of an existing todo or note; '
            + 'set_todo_done ticks (done=true) or unticks (done=false) a todo; remove deletes one todo or note.',
        },
        text: {
          type: 'string',
          description: 'Entry text for add_todo, add_note, or update_entry. Required for those actions; at most 2000 characters.',
        },
        id: {
          type: 'string',
          description: 'Entry id from list. Required for update_entry, set_todo_done and remove.',
        },
        done: {
          type: 'boolean',
          description: 'Target checked state for set_todo_done: true marks the todo done, false reopens it.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const action = sanitizeString(args && args.action, 40)
      const sessionId = sessionIdOf(exec && exec.agent)
        || (exec && typeof exec.sessionId === 'string' ? exec.sessionId : null)
      try {
        const cwd = resolveSessionCwd(ctx, sessionId)
        const workspace = cwd ? workspaceOf(cwd) : null
        if (action === 'list') {
          await ensureStore()
          return formatBoard(payloadOf(workspace))
        }
        const result = await mutateStore(workspace, {
          action,
          text: args && args.text,
          id: args && args.id,
          done: args && args.done,
        })
        return formatBoard(result, '已处理：' + result.message)
      } catch (error) {
        return '全局待办操作失败：' + messageOf(error)
      }
    },
  }
}

/* ------------------------------------------------------------------ *
 * Plugin entry
 * ------------------------------------------------------------------ */

export async function apply(ctx) {
  try {
    await ensureStore()
  } catch {
    store = emptyStore()
  }

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: ROUTE_PREFIX,
      // Explicit authentication requirement: DSH WebServer admits the route through
      // its authenticated, live peer check before our handler is reached. The default
      // is already 'required'; spelling it out pins this security boundary in place.
      // The handler also does its own same-origin check as defense in depth.
      auth: 'required',
      handler: createHandler(ctx),
    }),
  )

  ctx.effect(() => ctx.tools.register(createBoardTool(ctx)))
}
