/**
 * 待办记事 — client half.
 *
 * A small floating window docked to the right of the conversation that shows the
 * global todo-and-notes board shared by every workspace. Every entry keeps the
 * workspace it came from; the window refreshes while it is open so entries
 * written by any agent appear without a reload.
 *
 * Registrations:
 *   sidebar.footer.action                    the trigger (right after 记忆上下文)
 *   shell.overlay                            the floating window
 *   conversation.session.header.utilities    invisible bridge: publishes which
 *                                            session (and its cwd) is on screen
 */
window.__ModuleLoader__.load({
  id: '@guiyuan77/dsh-todo',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const API = '/workspace-board/api'
    const POLL_MS = 3000
    const WINDOW_API = `${API}/window`
    const WINDOW_STORAGE_KEY = 'dsh.workspace-board.window.v1'

    /* ---------------------------------------------------------------- *
     * Text
     * ---------------------------------------------------------------- */

    const TEXT = {
      zh: {
        trigger: '待办记事',
        'panel.title': '共享待办记事',
        'panel.hint': '所有工作区共用一份清单',
        'panel.scope': '全局共享',
        'panel.scopeTitle': '所有工作区以及未绑定工作区的会话，共用这一份待办与记事',
        'panel.updated': '更新于 {time}',
        'window.dragHint': '按住标题栏拖动窗口 · 位置与大小会自动记住',
        'window.resizeTitle': '拖动调整大小（聚焦后可用方向键微调）',
        'window.resizeLabel': '调整窗口大小，当前 {width} × {height}',
        'window.size': '{width} × {height}',
        'origin.prefix': '来源',
        'origin.none': '未标记来源',
        'origin.title': '来源工作区：{path}',
        'origin.noneTitle': '未标记来源：添加时当前会话未绑定工作区',
        'composer.origin': '新条目来源：{name}',
        'composer.originNone': '当前会话未绑定工作区 · 新条目来源未标记',
        'section.todos': '待办',
        'section.notes': '记事',
        'empty.todos': '还没有待办。让 agent 记一条，或在下面添加。',
        'empty.notes': '还没有记事。',
        'placeholder': '写下要记住的事…',
        'action.addTodo': '加到待办',
        'action.addNote': '记为记事',
        'action.refresh': '刷新',
        'action.close': '关闭',
        'action.remove': '删除',
        'action.toggle': '勾选完成',
        'action.edit': '编辑',
        'action.save': '保存',
        'action.cancel': '取消',
        'action.editTodo': '编辑此待办',
        'action.editNote': '编辑此记事',
        'action.previewHint': '点击预览全文',
        'action.closePreview': '关闭预览',
        'preview.todoTitle': '待办 · 完整内容',
        'preview.noteTitle': '记事 · 完整内容',
        'preview.sub': '按 Esc 或点击关闭返回列表',
        'preview.count': '{count} 字',
        'preview.edit': '编辑内容',
        'edit.hint': 'Enter 保存 · Shift+Enter 换行 · Esc 取消',
        'edit.count': '{count}/2000',
        'edit.empty': '内容不能为空',
        'edit.saving': '保存中…',
        'edit.error': '保存失败：{message}',
        'edit.lockedHint': '请先保存或取消当前修改',
        'state.loading': '读取中…',
        'state.error': '读取失败：{message}',
        'state.retry': '重试',
        'state.pending': '保存中…',
        'count.done': '已完成 {done}/{total}',
        'count.notes': '{total} 条',
      },
      en: {
        trigger: 'Todo & notes',
        'panel.title': 'Shared todos & notes',
        'panel.hint': 'one list for every workspace',
        'panel.scope': 'Shared globally',
        'panel.scopeTitle': 'Every workspace, and sessions without one, share this single todo and notes list',
        'panel.updated': 'updated {time}',
        'window.dragHint': 'Drag the header to move · position and size are remembered',
        'window.resizeTitle': 'Drag to resize (or focus and use arrow keys)',
        'window.resizeLabel': 'Resize window, currently {width} × {height}',
        'window.size': '{width} × {height}',
        'origin.prefix': 'from',
        'origin.none': 'unmarked',
        'origin.title': 'Source workspace: {path}',
        'origin.noneTitle': 'No source workspace: this session had no workspace when the entry was added',
        'composer.origin': 'New entries from: {name}',
        'composer.originNone': 'No session workspace · new entries are unmarked',
        'section.todos': 'Todos',
        'section.notes': 'Notes',
        'empty.todos': 'No todos yet. Ask the agent to add one, or add it below.',
        'empty.notes': 'No notes yet.',
        'placeholder': 'Write down what must not be forgotten…',
        'action.addTodo': 'Add todo',
        'action.addNote': 'Save note',
        'action.refresh': 'Refresh',
        'action.close': 'Close',
        'action.remove': 'Remove',
        'action.toggle': 'Toggle done',
        'action.edit': 'Edit',
        'action.save': 'Save',
        'action.cancel': 'Cancel',
        'action.editTodo': 'Edit this todo',
        'action.editNote': 'Edit this note',
        'action.previewHint': 'Click to preview the full text',
        'action.closePreview': 'Close preview',
        'preview.todoTitle': 'Todo · Full text',
        'preview.noteTitle': 'Note · Full text',
        'preview.sub': 'Press Esc or close to return to the list',
        'preview.count': '{count} characters',
        'preview.edit': 'Edit text',
        'edit.hint': 'Enter saves · Shift+Enter adds a newline · Esc cancels',
        'edit.count': '{count}/2000',
        'edit.empty': 'Content cannot be empty',
        'edit.saving': 'Saving…',
        'edit.error': 'Could not save: {message}',
        'edit.lockedHint': 'Save or cancel the current edit first',
        'state.loading': 'Loading…',
        'state.error': 'Could not load the board: {message}',
        'state.retry': 'Retry',
        'state.pending': 'Saving…',
        'count.done': '{done}/{total} done',
        'count.notes': '{total}',
      },
    }

    let language = 'zh'
    try {
      language = /^zh/i.test(String(navigator.language || navigator.userLanguage || '')) ? 'zh' : 'en'
    } catch {
      language = 'zh'
    }

    function phrase(key, params) {
      const table = TEXT[language] || TEXT.zh
      const template = table[key] !== undefined ? table[key] : TEXT.zh[key] !== undefined ? TEXT.zh[key] : key
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (_whole, name) => (params[name] === undefined ? '' : String(params[name])))
    }

    /* ---------------------------------------------------------------- *
     * Store shared by the trigger, the bridge and the window
     * ---------------------------------------------------------------- */

    const store = {
      open: false,
      loading: false,
      error: null,
      errorStatus: 0,
      sessionId: null,
      cwd: null,
      workspace: null,
      board: null,
      stats: null,
      pending: null,
      geometry: null,
      listeners: new Set(),
    }

    function emit() {
      for (const listener of Array.from(store.listeners)) {
        try {
          listener()
        } catch {
          // a broken subscriber must not break the others
        }
      }
    }

    function setState(patch) {
      Object.assign(store, patch)
      emit()
    }

    function subscribe(listener) {
      store.listeners.add(listener)
      return () => {
        store.listeners.delete(listener)
      }
    }

    function useStoreState() {
      const [, setTick] = React.useState(0)
      React.useEffect(() => subscribe(() => setTick((tick) => tick + 1)), [])
      return store
    }

    /* ---------------------------------------------------------------- *
     * Window geometry: drag, resize and remember
     * ---------------------------------------------------------------- */

    let windowGeometryRevision = 0
    let windowGeometryHydrated = false
    let windowSaveChain = Promise.resolve()

    function clampValue(value, min, max) {
      return Math.min(Math.max(value, min), max)
    }

    function currentViewport() {
      let width = 1024
      let height = 768
      try {
        if (window.innerWidth > 0) width = window.innerWidth
        if (window.innerHeight > 0) height = window.innerHeight
      } catch {
        // Keep the fallback viewport in non-browser contexts.
      }
      return { width, height }
    }

    function windowBounds() {
      const viewport = currentViewport()
      const maxWidth = Math.min(720, Math.max(240, viewport.width - 24))
      const maxHeight = Math.min(2000, Math.max(240, viewport.height - 24))
      return {
        viewport,
        minWidth: Math.min(320, maxWidth),
        maxWidth,
        minHeight: Math.min(340, maxHeight),
        maxHeight,
      }
    }

    function clampWindowGeometry(raw) {
      if (!raw || typeof raw !== 'object') return null
      const numbers = [raw.x, raw.y, raw.w, raw.h]
      if (numbers.some((value) => typeof value !== 'number' || !Number.isFinite(value))) return null
      const bounds = windowBounds()
      const width = clampValue(Math.round(numbers[2]), bounds.minWidth, bounds.maxWidth)
      const height = clampValue(Math.round(numbers[3]), bounds.minHeight, bounds.maxHeight)
      const maxX = Math.max(12, bounds.viewport.width - width - 12)
      const maxY = Math.max(12, bounds.viewport.height - height - 12)
      return {
        x: clampValue(Math.round(numbers[0]), 12, maxX),
        y: clampValue(Math.round(numbers[1]), 12, maxY),
        w: width,
        h: height,
      }
    }

    function defaultWindowGeometry() {
      const bounds = windowBounds()
      const width = bounds.viewport.width
      const height = bounds.viewport.height
      const compact = width <= 760
      const preferredWidth = compact ? width - 20 : 360
      const preferredHeight = compact ? Math.round(height * 0.62) : 420
      const w = clampValue(preferredWidth, bounds.minWidth, bounds.maxWidth)
      const h = clampValue(preferredHeight, bounds.minHeight, bounds.maxHeight)
      const x = compact ? 10 : width - w - 16
      const y = compact ? height - 74 - h : Math.min(88, height - h - 12)
      return clampWindowGeometry({ x, y, w, h })
    }

    // The remembered placement is a preference, not the current on-screen rect.
    // A smaller viewport may clamp it for display; only an explicit move/resize
    // replaces the preference, so growing the viewport again restores it.
    function sanitizeWindowGeometry(raw) {
      if (!raw || typeof raw !== 'object') return null
      const numbers = [raw.x, raw.y, raw.w, raw.h]
      if (numbers.some((value) => typeof value !== 'number' || !Number.isFinite(value))) return null
      return {
        x: clampValue(Math.round(numbers[0]), 0, 100000),
        y: clampValue(Math.round(numbers[1]), 0, 100000),
        w: clampValue(Math.round(numbers[2]), 240, 2000),
        h: clampValue(Math.round(numbers[3]), 240, 4000),
      }
    }

    function sameWindowGeometry(a, b) {
      return !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
    }

    function resizeWindowGeometry(start, deltaX, deltaY) {
      const bounds = windowBounds()
      const maxWidth = Math.max(bounds.minWidth, Math.min(bounds.maxWidth, bounds.viewport.width - start.x - 12))
      const maxHeight = Math.max(bounds.minHeight, Math.min(bounds.maxHeight, bounds.viewport.height - start.y - 12))
      return {
        x: start.x,
        y: start.y,
        w: clampValue(Math.round(start.w + deltaX), bounds.minWidth, maxWidth),
        h: clampValue(Math.round(start.h + deltaY), bounds.minHeight, maxHeight),
      }
    }

    function applyWindowGeometry(next) {
      if (!next) return false
      const current = store.geometry
      if (current && sameWindowGeometry(current, next)) return false
      windowGeometryRevision += 1
      setState({ geometry: next })
      return true
    }

    function readLocalWindowGeometry() {
      try {
        const raw = window.localStorage.getItem(WINDOW_STORAGE_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        const geometry = sanitizeWindowGeometry(parsed && parsed.geometry)
        if (!geometry) return null
        const updatedAt = Number(parsed && parsed.updatedAt)
        return { geometry, updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0 }
      } catch {
        return null
      }
    }

    function writeLocalWindowGeometry(geometry) {
      try {
        window.localStorage.setItem(WINDOW_STORAGE_KEY, JSON.stringify({ version: 1, geometry, updatedAt: Date.now() }))
      } catch {
        // Local storage is only a cache; the host copy still persists.
      }
    }

    function timeValue(value) {
      const parsed = Date.parse(String(value || ''))
      return Number.isFinite(parsed) ? parsed : 0
    }

    function persistWindowGeometry() {
      const geometry = sanitizeWindowGeometry(store.geometry) || clampWindowGeometry(store.geometry)
      if (!geometry) return Promise.resolve()
      writeLocalWindowGeometry(geometry)
      const send = async () => {
        try {
          await requestJson(WINDOW_API, {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ window: geometry }),
          })
        } catch {
          // Keep the synchronous local copy; a later load can retry it.
        }
      }
      windowSaveChain = windowSaveChain.then(send, send)
      return windowSaveChain
    }

    function hydrateWindowGeometry() {
      if (windowGeometryHydrated) return
      windowGeometryHydrated = true
      const local = readLocalWindowGeometry()
      if (local && !sameWindowGeometry(store.geometry, local.geometry)) setState({ geometry: local.geometry })
      const revisionAtStart = windowGeometryRevision
      requestJson(WINDOW_API, { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
        .then((data) => {
          if (windowGeometryRevision !== revisionAtStart) return
          const remote = sanitizeWindowGeometry(data && data.window)
          const remoteAt = timeValue(data && data.updatedAt)
          const latestLocal = readLocalWindowGeometry()
          if (!remote) {
            if (latestLocal) persistWindowGeometry()
            return
          }
          if (latestLocal && latestLocal.updatedAt > remoteAt && !sameWindowGeometry(latestLocal.geometry, remote)) {
            if (!sameWindowGeometry(store.geometry, latestLocal.geometry)) setState({ geometry: latestLocal.geometry })
            persistWindowGeometry()
            return
          }
          if (!sameWindowGeometry(store.geometry, remote)) setState({ geometry: remote })
          writeLocalWindowGeometry(remote)
        })
        .catch(() => {
          // Offline or old host: the local copy still keeps the window usable.
        })
    }

    /* ---------------------------------------------------------------- *
     * Host calls
     * ---------------------------------------------------------------- */

    let loadSequence = 0

    function queryString(params) {
      const parts = []
      for (const [name, value] of Object.entries(params)) {
        if (value === null || value === undefined || value === '') continue
        parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
      }
      return parts.length ? `?${parts.join('&')}` : ''
    }

    async function requestJson(url, options) {
      let response
      try {
        response = await fetch(url, options)
      } catch (error) {
        const failure = new Error(String((error && error.message) || error))
        failure.status = 0
        throw failure
      }
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || !payload || payload.ok !== true) {
        const failure = new Error((payload && payload.error) || `HTTP ${response.status}`)
        failure.status = response.status
        throw failure
      }
      return payload
    }

    function applyPayload(data) {
      setState({
        workspace: data.workspace || null,
        board: data.board || null,
        stats: data.stats || null,
        error: null,
        errorStatus: 0,
        loading: false,
      })
    }

    async function loadBoard(quiet) {
      const sessionId = store.sessionId
      const cwd = store.cwd
      // The board is global: a session or workspace is never required. The
      // session and cwd only tell the host where a newly added entry comes from.
      const sequence = ++loadSequence
      if (!quiet) setState({ loading: true, error: null, errorStatus: 0 })
      try {
        const data = await requestJson(`${API}/board${queryString({ session: sessionId, cwd })}`, {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/json' },
        })
        if (sequence !== loadSequence) return
        applyPayload(data)
      } catch (error) {
        if (sequence !== loadSequence) return
        setState({
          loading: false,
          error: String((error && error.message) || error),
          errorStatus: (error && error.status) || 0,
        })
      }
    }

    async function sendAction(payload) {
      if (store.pending) return false
      const sessionId = store.sessionId
      const cwd = store.cwd
      setState({ pending: payload.action })
      try {
        const data = await requestJson(`${API}/board`, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ ...payload, session: sessionId, cwd }),
        })
        ++loadSequence
        const sameView = sessionId === store.sessionId && cwd === store.cwd
        if (sameView) {
          applyPayload(data)
        } else {
          setState({
            board: data.board || null,
            stats: data.stats || null,
            error: null,
            errorStatus: 0,
            loading: false,
          })
        }
        setState({ pending: null })
        if (!sameView) loadBoard(true)
        return true
      } catch (error) {
        setState({
          pending: null,
          error: String((error && error.message) || error),
          errorStatus: (error && error.status) || 0,
        })
        return false
      }
    }

    function togglePanel() {
      if (store.open) {
        closePanel()
        return
      }
      const geometry = sanitizeWindowGeometry(store.geometry) || defaultWindowGeometry()
      setState({ open: true, geometry })
      loadBoard(false)
    }

    function closePanel() {
      if (!store.open) return
      persistWindowGeometry()
      setState({ open: false })
      window.setTimeout(() => {
        if (store.open) return
        try {
          if (triggerButton && typeof triggerButton.focus === 'function') triggerButton.focus({ preventScroll: true })
        } catch {}
      }, 0)
    }

    /* ---------------------------------------------------------------- *
     * Which session (and workspace) is on screen
     * ---------------------------------------------------------------- */

    const mountedSessions = new Map()

    function activeSessionEntry() {
      let best = null
      for (const [id, entry] of mountedSessions) {
        if (!best || entry.at > best.at) best = { id, cwd: entry.cwd, at: entry.at }
      }
      return best
    }

    function syncActiveSession() {
      const best = activeSessionEntry()
      const sessionId = best ? best.id : null
      const cwd = best ? best.cwd : null
      if (sessionId === store.sessionId && cwd === store.cwd) return
      // The list is shared, so it stays on screen while switching sessions;
      // only the provenance for entries added from now on changes.
      setState({ sessionId, cwd })
      if (store.open) loadBoard(true)
    }

    function noteSession(sessionId, cwd) {
      const previous = mountedSessions.get(sessionId)
      mountedSessions.set(sessionId, { cwd: cwd || (previous && previous.cwd) || null, at: Date.now() })
      syncActiveSession()
    }

    function forgetSession(sessionId) {
      if (!mountedSessions.has(sessionId)) return
      mountedSessions.delete(sessionId)
      syncActiveSession()
    }

    function BridgeWithSessions(props) {
      const sessionId = props.sessionId
      let cwd = null
      try {
        const value = props.useSessions((snapshot) => {
          if (!snapshot || !snapshot.byId) return null
          const entry = snapshot.byId[sessionId]
          return entry && typeof entry.cwd === 'string' && entry.cwd ? entry.cwd : null
        })
        cwd = typeof value === 'string' && value ? value : null
      } catch {
        // an unexpected snapshot shape must not break the conversation header
        cwd = null
      }
      React.useEffect(() => {
        if (!sessionId) return undefined
        noteSession(sessionId, cwd)
        return () => {
          forgetSession(sessionId)
        }
      }, [sessionId, cwd])
      return null
    }

    function BridgeWithoutSessions(props) {
      const sessionId = props.sessionId
      React.useEffect(() => {
        if (!sessionId) return undefined
        noteSession(sessionId, null)
        return () => {
          forgetSession(sessionId)
        }
      }, [sessionId])
      return null
    }

    function SessionBridge(props) {
      return typeof props.useSessions === 'function' ? h(BridgeWithSessions, props) : h(BridgeWithoutSessions, props)
    }

    /* ---------------------------------------------------------------- *
     * Icons
     * ---------------------------------------------------------------- */

    function glyph(size, strokeWidth, children) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        children,
      )
    }

    function IconBoard(props) {
      const size = (props && props.size) || 16
      return glyph(size, 1.7, [
        h('rect', { key: 'card', x: 4.1, y: 3.4, width: 15.8, height: 17.2, rx: 3.4 }),
        h('path', { key: 'check', d: 'm8.3 11.9 2.2 2.2 4.8-5' }),
        h('path', { key: 'line', d: 'M8.3 18.1h7.4' }),
      ])
    }

    function IconGlobe(props) {
      return glyph((props && props.size) || 13, 1.7, [
        h('circle', { key: 'c', cx: 12, cy: 12, r: 8.4 }),
        h('path', { key: 'm', d: 'M3.8 12h16.4' }),
        h('path', { key: 'w', d: 'M12 3.6c2.5 2.3 3.9 5 3.9 8.4s-1.4 6.1-3.9 8.4c-2.5-2.3-3.9-5-3.9-8.4s1.4-6.1 3.9-8.4Z' }),
      ])
    }

    function IconPlus(props) {
      return glyph((props && props.size) || 15, 2, [
        h('path', { key: 'a', d: 'M12 5.6v12.8' }),
        h('path', { key: 'b', d: 'M5.6 12h12.8' }),
      ])
    }

    function IconNote(props) {
      return glyph((props && props.size) || 15, 1.7, [
        h('path', { key: 'body', d: 'M4.8 19.2 5.7 15.5 16.2 5a2 2 0 0 1 2.8 0l.1.1a2 2 0 0 1 0 2.8L8.5 18.3l-3.7.9Z' }),
        h('path', { key: 'tip', d: 'm14.6 6.5 2.9 2.9' }),
      ])
    }

    function IconEdit(props) {
      return glyph((props && props.size) || 13, 1.7, [
        h('path', { key: 'box', d: 'M12.5 5.5H7A2.5 2.5 0 0 0 4.5 8v9A2.5 2.5 0 0 0 7 19.5h9a2.5 2.5 0 0 0 2.5-2.5v-5.5' }),
        h('path', { key: 'pen', d: 'M16.4 3.9a2 2 0 0 1 2.8 2.8l-6.8 6.8-3.3.6.6-3.2Z' }),
        h('path', { key: 'tip', d: 'm14.9 5.4 3 3' }),
      ])
    }

    function IconRefresh(props) {
      return glyph((props && props.size) || 15, 1.8, [
        h('path', { key: 'head', d: 'M20.2 6.2v5h-5' }),
        h('path', { key: 'arc', d: 'M19.3 14.3a7.4 7.4 0 1 1-2.1-6.5l2.9 2.6' }),
      ])
    }

    function IconClose(props) {
      return glyph((props && props.size) || 15, 1.9, [
        h('path', { key: 'a', d: 'M6.6 6.6l10.8 10.8' }),
        h('path', { key: 'b', d: 'M17.4 6.6 6.6 17.4' }),
      ])
    }

    function IconFolder(props) {
      return glyph((props && props.size) || 13, 1.7, [
        h('path', {
          key: 'f',
          d: 'M4 7.9a2.3 2.3 0 0 1 2.3-2.3h3.1l1.7 2h6.6A2.3 2.3 0 0 1 20 9.9v6.3a2.3 2.3 0 0 1-2.3 2.3H6.3A2.3 2.3 0 0 1 4 16.2Z',
        }),
      ])
    }

    function IconCheck(props) {
      return glyph((props && props.size) || 12, 2.6, [h('path', { key: 'c', d: 'm5.2 12.5 4.4 4.4L18.9 7.2' })])
    }

    function IconTrash(props) {
      return glyph((props && props.size) || 14, 1.7, [
        h('path', { key: 'lid', d: 'M5.7 7.3h12.6' }),
        h('path', { key: 'top', d: 'M9.7 7.3V5.7c0-.8.6-1.4 1.4-1.4h1.8c.8 0 1.4.6 1.4 1.4v1.6' }),
        h('path', { key: 'body', d: 'M7.5 7.3l.6 11c.05.9.8 1.6 1.7 1.6h4.4c.9 0 1.65-.7 1.7-1.6l.6-11' }),
      ])
    }

    function IconSpark(props) {
      return glyph((props && props.size) || 22, 1.6, [
        h('path', { key: 'star', d: 'M12 3.8l1.9 4.8 4.8 1.9-4.8 1.9L12 17.2l-1.9-4.8L5.3 10.5l4.8-1.9Z' }),
        h('path', { key: 'dot', d: 'M18.4 16.4v3.2M16.8 18h3.2' }),
      ])
    }

    function IconResize(props) {
      return glyph((props && props.size) || 13, 1.8, [
        h('path', { key: 'outer', d: 'M20.2 8.6 8.6 20.2' }),
        h('path', { key: 'inner', d: 'm20.2 14.7-5.5 5.5' }),
      ])
    }

    /* ---------------------------------------------------------------- *
     * Formatting
     * ---------------------------------------------------------------- */

    function pad(value) {
      return value < 10 ? `0${value}` : String(value)
    }

    function formatTime(value) {
      if (!value) return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      const now = new Date()
      const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
      const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
      return sameDay ? clock : `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${clock}`
    }

    /* ---------------------------------------------------------------- *
     * Actions
     * ---------------------------------------------------------------- */

    let draftReader = () => ''
    let draftClearer = () => {}

    function draftOf() {
      return String(draftReader() || '').trim()
    }

    function clearDraft() {
      draftClearer()
    }

    function addTodo() {
      const text = draftOf()
      if (!text) return
      sendAction({ action: 'add_todo', text }).then((ok) => {
        if (ok) clearDraft()
      })
    }

    function addNote() {
      const text = draftOf()
      if (!text) return
      sendAction({ action: 'add_note', text }).then((ok) => {
        if (ok) clearDraft()
      })
    }

    function toggleTodo(todo) {
      sendAction({ action: 'set_todo_done', id: todo.id, done: todo.done !== true })
    }

    function removeEntry(id) {
      sendAction({ action: 'remove', id })
    }

    let triggerButton = null

    function captureTrigger(node) {
      triggerButton = node
    }

    /* ---------------------------------------------------------------- *
     * Floating window
     * ---------------------------------------------------------------- */

    function WorkspaceBoardTrigger(props) {
      const wide = !!(props && props.wide)
      const state = useStoreState()
      return h(
        'button',
        {
          type: 'button',
          ref: captureTrigger,
          className: `wb-trigger${state.open ? ' wb-trigger-on' : ''}`,
          title: phrase('trigger'),
          'aria-label': phrase('trigger'),
          'aria-expanded': state.open ? 'true' : 'false',
          onClick: togglePanel,
        },
        h('span', { className: 'wb-trigger-icon' }, h(IconBoard, { size: 16 })),
        wide ? h('span', { className: 'wb-trigger-label' }, phrase('trigger'), state.open ? h('span', { className: 'wb-trigger-dot' }) : null) : null,
      )
    }

    function OriginTag(props) {
      const origin = props.origin
      const label = origin && (origin.name || origin.path) ? (origin.name || origin.path) : phrase('origin.none')
      const title = origin && origin.path
        ? phrase('origin.title', { path: origin.path })
        : phrase('origin.noneTitle')
      return h(
        'span',
        { className: `wb-origin${origin ? '' : ' wb-origin-none'}`, title },
        h(IconFolder, { size: 11 }),
        h('span', { className: 'wb-origin-prefix' }, phrase('origin.prefix')),
        h('span', { className: 'wb-origin-name' }, label),
      )
    }

    function EntryMeta(props) {
      const time = formatTime(props.createdAt)
      return h(
        'div',
        { className: 'wb-meta' },
        h(OriginTag, { origin: props.origin }),
        time ? h('span', { className: 'wb-meta-sep', 'aria-hidden': 'true' }, '·') : null,
        time ? h('span', { className: 'wb-meta-time' }, time) : null,
      )
    }

    function EntryEditor(props) {
      const editing = props.editing
      const length = String(editing.text).length
      const empty = String(editing.text).trim().length === 0
      const note = empty
        ? phrase('edit.empty')
        : props.busy
          ? phrase('edit.saving')
          : props.error
            ? phrase('edit.error', { message: props.error })
            : phrase('edit.hint')
      return h(
        'div',
        { className: 'wb-edit' },
        h('textarea', {
          ref: props.inputRef,
          className: 'wb-edit-input',
          'aria-label': editing.kind === 'todo' ? phrase('action.editTodo') : phrase('action.editNote'),
          'aria-invalid': props.error ? 'true' : undefined,
          rows: 3,
          maxLength: 2000,
          spellCheck: false,
          value: editing.text,
          disabled: props.busy,
          onChange: (event) => props.onChange(event.target.value),
          onKeyDown: props.onKeyDown,
        }),
        h(
          'div',
          { className: 'wb-edit-foot' },
          h(
            'span',
            { className: `wb-edit-note${props.error ? ' wb-edit-error' : ''}`, role: props.error ? 'alert' : undefined },
            note,
          ),
          h(
            'div',
            { className: 'wb-edit-actions' },
            h('span', { className: 'wb-edit-count' }, phrase('edit.count', { count: length })),
            h(
              'button',
              { type: 'button', className: 'wb-btn wb-btn-small', disabled: props.busy, onClick: props.onCancel },
              phrase('action.cancel'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'wb-btn wb-btn-small wb-btn-primary',
                disabled: props.busy || empty,
                onClick: props.onSave,
              },
              h(IconCheck, { size: 11 }),
              h('span', null, props.busy ? phrase('edit.saving') : phrase('action.save')),
            ),
          ),
        ),
      )
    }

    function EntryPreview(props) {
      const preview = props.preview
      const entry = props.entry
      if (!preview || !entry) return null
      const title = phrase(preview.kind === 'todo' ? 'preview.todoTitle' : 'preview.noteTitle')
      const text = String(entry.text || '')
      return h(
        'div',
        {
          className: 'wb-preview',
          ref: props.rootRef,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': title,
          tabIndex: -1,
          onKeyDown: props.onKeyDown,
        },
        h(
          'div',
          { className: 'wb-preview-head' },
          h(
            'div',
            { className: 'wb-preview-heading' },
            h('div', { className: 'wb-preview-title' }, title),
            h('div', { className: 'wb-preview-sub' }, phrase('preview.sub')),
          ),
          h(
            'div',
            { className: 'wb-preview-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'wb-btn wb-btn-small wb-preview-edit',
                title: phrase('preview.edit'),
                'aria-label': phrase('preview.edit'),
                disabled: props.busy === true,
                onClick: props.onEdit,
              },
              h(IconEdit, { size: 12 }),
              h('span', null, phrase('action.edit')),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'wb-icon-btn',
                title: phrase('action.closePreview'),
                'aria-label': phrase('action.closePreview'),
                onClick: props.onClose,
              },
              h(IconClose, { size: 15 }),
            ),
          ),
        ),
        h('div', { className: 'wb-preview-body' }, h('div', { className: 'wb-preview-text' }, text)),
        h(
          'div',
          { className: 'wb-preview-foot' },
          h(EntryMeta, { origin: entry.origin, createdAt: entry.createdAt }),
          h('span', { className: 'wb-preview-count' }, phrase('preview.count', { count: text.length })),
        ),
      )
    }
    function RowTools(props) {
      return h(
        'div',
        { className: 'wb-row-tools' },
        h(
          'button',
          {
            type: 'button',
            className: 'wb-icon-btn wb-row-tool',
            title: props.editLabel,
            'aria-label': props.editLabel,
            'data-wb-edit-key': props.entryKey,
            disabled: props.disabled,
            onClick: props.onEdit,
          },
          h(IconEdit, { size: 13 }),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'wb-icon-btn wb-row-tool',
            title: phrase('action.remove'),
            'aria-label': phrase('action.remove'),
            disabled: props.disabled,
            onClick: props.onRemove,
          },
          h(IconTrash, { size: 13 }),
        ),
      )
    }

    function TodoRow(props) {
      const todo = props.todo
      const editing = props.editing
      const busy = props.busy === true || store.pending !== null
      const locked = busy || props.editingAny === true
      const key = 'todo:' + todo.id
      return h(
        'li',
        { className: `wb-todo${todo.done ? ' wb-todo-done' : ''}${editing ? ' wb-todo-editing' : ''}` },
        h(
          'button',
          {
            type: 'button',
            className: `wb-check${todo.done ? ' wb-check-on' : ''}`,
            role: 'checkbox',
            'aria-checked': todo.done ? 'true' : 'false',
            title: phrase('action.toggle'),
            'aria-label': phrase('action.toggle'),
            disabled: locked,
            onClick: () => toggleTodo(todo),
          },
          todo.done ? h(IconCheck, { size: 11 }) : null,
        ),
        h(
          'div',
          { className: 'wb-todo-main' },
          editing
            ? h(EntryEditor, {
                editing,
                busy,
                error: props.editError,
                inputRef: props.inputRef,
                onChange: props.onChangeEdit,
                onKeyDown: props.onKeyDownEdit,
                onSave: props.onSaveEdit,
                onCancel: props.onCancelEdit,
              })
            : h(
                'button',
                {
                  type: 'button',
                  className: 'wb-text-trigger',
                  title: phrase('action.previewHint'),
                  'aria-haspopup': 'dialog',
                  'data-wb-preview-key': key,
                  disabled: locked,
                  onClick: () => props.onPreview(todo),
                },
                h('span', { className: 'wb-todo-text' }, todo.text),
              ),
          h(EntryMeta, { origin: todo.origin, createdAt: todo.createdAt }),
        ),
        editing
          ? null
          : h(RowTools, {
              entryKey: key,
              editLabel: phrase('action.editTodo'),
              disabled: locked,
              onEdit: () => props.onEdit(todo),
              onRemove: () => removeEntry(todo.id),
            }),
      )
    }

    function NoteRow(props) {
      const note = props.note
      const editing = props.editing
      const busy = props.busy === true || store.pending !== null
      const locked = busy || props.editingAny === true
      const key = 'note:' + note.id
      return h(
        'li',
        { className: `wb-note${editing ? ' wb-note-editing' : ''}` },
        h(
          'div',
          { className: 'wb-note-body' },
          editing
            ? h(EntryEditor, {
                editing,
                busy,
                error: props.editError,
                inputRef: props.inputRef,
                onChange: props.onChangeEdit,
                onKeyDown: props.onKeyDownEdit,
                onSave: props.onSaveEdit,
                onCancel: props.onCancelEdit,
              })
            : h(
                'button',
                {
                  type: 'button',
                  className: 'wb-text-trigger',
                  title: phrase('action.previewHint'),
                  'aria-haspopup': 'dialog',
                  'data-wb-preview-key': key,
                  disabled: locked,
                  onClick: () => props.onPreview(note),
                },
                h('span', { className: 'wb-note-text' }, note.text),
              ),
          h(EntryMeta, { origin: note.origin, createdAt: note.createdAt }),
        ),
        editing
          ? null
          : h(RowTools, {
              entryKey: key,
              editLabel: phrase('action.editNote'),
              disabled: locked,
              onEdit: () => props.onEdit(note),
              onRemove: () => removeEntry(note.id),
            }),
      )
    }

    function SectionHead(props) {
      return h(
        'div',
        { className: 'wb-section-head' },
        h('span', { className: 'wb-section-title' }, props.title),
        props.meta ? h('span', { className: 'wb-section-meta' }, props.meta) : null,
      )
    }

    function WorkspaceBoardPanel() {
      const state = useStoreState()
      const [draft, setDraft] = React.useState('')
      const [editing, setEditing] = React.useState(null)
      const [preview, setPreview] = React.useState(null)
      const [editError, setEditError] = React.useState(null)
      const inputRef = React.useRef(null)
      const editInputRef = React.useRef(null)
      const previewRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const previousEditingKeyRef = React.useRef(null)
      const previousPreviewKeyRef = React.useRef(null)
      const open = state.open
      const [mounted, setMounted] = React.useState(open)
      const [interaction, setInteraction] = React.useState(null)
      const interactionRef = React.useRef(null)
      const geometryFrameRef = React.useRef(0)
      const pendingGeometryRef = React.useRef(null)
      const closing = !open && mounted
      const board = state.board
      const todos = board && Array.isArray(board.todos) ? board.todos : []
      const notes = board && Array.isArray(board.notes) ? board.notes : []
      const stats = state.stats || { todoTotal: 0, todoDone: 0, todoOpen: 0, noteTotal: 0 }
      const editingKey = editing ? editing.kind + ':' + editing.id : null
      const previewKey = preview ? preview.kind + ':' + preview.id : null
      const previewEntry = preview
        ? preview.kind === 'todo'
          ? todos.find((todo) => todo.id === preview.id) || null
          : notes.find((note) => note.id === preview.id) || null
        : null
      const busy = state.pending !== null

      React.useEffect(() => {
        draftReader = () => draft
        draftClearer = () => setDraft('')
        return () => {
          draftReader = () => ''
          draftClearer = () => {}
        }
      }, [draft])

      React.useEffect(() => {
        if (!open) return undefined
        const timer = window.setTimeout(() => {
          if (inputRef.current && typeof inputRef.current.focus === 'function') inputRef.current.focus()
        }, 40)
        return () => window.clearTimeout(timer)
      }, [open])

      React.useEffect(() => {
        if (!open) return undefined
        if (!editingKey) {
          const previous = previousEditingKeyRef.current
          previousEditingKeyRef.current = null
          if (previous && !previewKey) focusRowControl('data-wb-edit-key', previous)
          return undefined
        }
        previousEditingKeyRef.current = editingKey
        const timer = window.setTimeout(() => {
          const node = editInputRef.current
          if (!node) return
          if (typeof node.focus === 'function') node.focus()
          try {
            if (typeof node.setSelectionRange === 'function') {
              const end = String(node.value || '').length
              node.setSelectionRange(end, end)
            }
          } catch {}
        }, 20)
        return () => window.clearTimeout(timer)
      }, [open, editingKey, previewKey])

      React.useEffect(() => {
        if (!open) return undefined
        if (!previewKey) {
          const previous = previousPreviewKeyRef.current
          previousPreviewKeyRef.current = null
          if (previous && !editingKey) focusRowControl('data-wb-preview-key', previous)
          return undefined
        }
        previousPreviewKeyRef.current = previewKey
        const timer = window.setTimeout(() => {
          if (previewRef.current && typeof previewRef.current.focus === 'function') previewRef.current.focus()
        }, 30)
        return () => window.clearTimeout(timer)
      }, [open, previewKey, editingKey])

      React.useEffect(() => {
        if (open) return undefined
        setEditing(null)
        setPreview(null)
        setEditError(null)
        previousEditingKeyRef.current = null
        previousPreviewKeyRef.current = null
        return undefined
      }, [open])

      React.useEffect(() => {
        if (!editingKey) return
        const exists = editing && (editing.kind === 'todo'
          ? todos.some((todo) => todo.id === editing.id)
          : notes.some((note) => note.id === editing.id))
        if (!exists) {
          setEditing(null)
          setEditError(null)
        }
      }, [editingKey, board])

      React.useEffect(() => {
        if (!previewKey) return
        const exists = preview && (preview.kind === 'todo'
          ? todos.some((todo) => todo.id === preview.id)
          : notes.some((note) => note.id === preview.id))
        if (!exists) setPreview(null)
      }, [previewKey, board])

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          event.preventDefault()
          if (interactionRef.current) {
            finishWindowInteraction()
            return
          }
          if (previewKey) {
            closePreview()
            return
          }
          if (editingKey) {
            cancelEdit()
            return
          }
          closePanel()
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [open, editingKey, previewKey])

      React.useEffect(() => {
        if (!open) return undefined
        const timer = window.setInterval(() => {
          loadBoard(true)
        }, POLL_MS)
        return () => window.clearInterval(timer)
      }, [open])

      React.useEffect(() => {
        const onFocus = () => {
          if (store.open) loadBoard(true)
        }
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
      }, [])

      React.useEffect(() => {
        if (open) {
          setMounted(true)
          return undefined
        }
        if (!mounted) return undefined
        const timer = window.setTimeout(() => setMounted(false), 150)
        return () => window.clearTimeout(timer)
      }, [open, mounted])

      React.useEffect(() => {
        if (!open) return undefined
        const onResize = () => {
          if (store.geometry) setState({ geometry: store.geometry })
        }
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [open])

      React.useEffect(() => () => {
        if (geometryFrameRef.current) {
          try {
            window.cancelAnimationFrame(geometryFrameRef.current)
          } catch {}
          geometryFrameRef.current = 0
        }
        interactionRef.current = null
      }, [])

      React.useEffect(() => {
        if (open || !interactionRef.current) return
        const active = interactionRef.current
        interactionRef.current = null
        setInteraction(null)
        if (geometryFrameRef.current) {
          try {
            window.cancelAnimationFrame(geometryFrameRef.current)
          } catch {}
          geometryFrameRef.current = 0
        }
        const pending = pendingGeometryRef.current
        pendingGeometryRef.current = null
        if (pending) applyWindowGeometry(pending)
        try {
          if (active.capture && active.pointerId !== undefined) active.capture.releasePointerCapture(active.pointerId)
        } catch {}
        persistWindowGeometry()
      }, [open])

      if (!open && !mounted) return null

      const geometry = clampWindowGeometry(state.geometry) || defaultWindowGeometry()
      const interactionClass = interaction === 'move' ? ' wb-panel-moving' : interaction === 'resize' ? ' wb-panel-resizing' : ''
      const panelClass = `wb-panel${interactionClass}${closing ? ' wb-panel-closing' : ''}`

      function focusRowControl(attribute, key) {
        const root = panelRef.current
        if (!root || typeof root.querySelectorAll !== 'function') return
        try {
          const nodes = root.querySelectorAll('[' + attribute + ']')
          for (let index = 0; index < nodes.length; index += 1) {
            const node = nodes[index]
            if (node && typeof node.getAttribute === 'function' && node.getAttribute(attribute) === key) {
              if (typeof node.focus === 'function') node.focus({ preventScroll: true })
              return
            }
          }
        } catch {}
      }

      function openPreview(kind, entry) {
        if (!entry || !entry.id) return
        setEditError(null)
        setPreview({ kind, id: entry.id })
      }

      function closePreview() {
        setPreview(null)
      }

      function beginEdit(kind, entry) {
        if (!entry || !entry.id || store.pending !== null) return
        setEditError(null)
        setPreview(null)
        setEditing({ kind, id: entry.id, text: String(entry.text || '') })
      }

      function cancelEdit() {
        if (store.pending !== null) return
        setEditError(null)
        setEditing(null)
      }

      function changeEditText(value) {
        setEditError(null)
        const text = String(value).slice(0, 2000)
        setEditing((current) => (current ? { ...current, text } : current))
      }

      async function saveEdit() {
        if (!editing || store.pending !== null) return
        const text = String(editing.text).trim()
        if (!text) return
        const id = editing.id
        setEditError(null)
        const ok = await sendAction({ action: 'update_entry', id, text })
        if (!ok) {
          setEditError(store.error || 'Unknown error')
          return
        }
        setEditing((current) => (current && current.id === id ? null : current))
      }

      function handleEditKeyDown(event) {
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        if (event.keyCode === 229) return
        if (event.key === 'Enter' && event.shiftKey) return
        if (event.key === 'Enter') {
          event.preventDefault()
          saveEdit()
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          cancelEdit()
        }
      }

      function handlePreviewKeyDown(event) {
        if (event.key !== 'Tab') return
        const root = previewRef.current
        if (!root || typeof root.querySelectorAll !== 'function') return
        let focusables = []
        try {
          focusables = Array.from(root.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        } catch {
          return
        }
        if (!focusables.length) {
          event.preventDefault()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        let active = null
        try {
          active = root.ownerDocument ? root.ownerDocument.activeElement : null
        } catch {}
        if (event.shiftKey) {
          if (active === first || active === root) {
            event.preventDefault()
            if (typeof last.focus === 'function') last.focus()
          }
        } else if (active === last || active === root) {
          event.preventDefault()
          if (typeof first.focus === 'function') first.focus()
        }
      }

      function startWindowInteraction(kind, event) {
        if (!open || closing || interactionRef.current) return
        if (event.button !== undefined && event.button !== 0) return
        if (kind === 'move') {
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest('button, a, input, textarea, select, [data-wb-no-drag]')) return
        }
        const startGeometry = clampWindowGeometry(store.geometry) || defaultWindowGeometry()
        if (!startGeometry) return
        event.preventDefault()
        const capture = event.currentTarget
        try {
          if (capture && typeof capture.setPointerCapture === 'function') capture.setPointerCapture(event.pointerId)
        } catch {}
        interactionRef.current = {
          kind,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startGeometry,
          capture,
        }
        setInteraction(kind)
      }

      function queueWindowGeometry(next) {
        if (!next) return
        pendingGeometryRef.current = next
        if (geometryFrameRef.current) return
        if (typeof window.requestAnimationFrame !== 'function') {
          pendingGeometryRef.current = null
          applyWindowGeometry(next)
          return
        }
        geometryFrameRef.current = window.requestAnimationFrame(() => {
          geometryFrameRef.current = 0
          const pending = pendingGeometryRef.current
          pendingGeometryRef.current = null
          if (pending) applyWindowGeometry(pending)
        })
      }

      function moveWindowInteraction(event) {
        const active = interactionRef.current
        if (!active) return
        if (active.pointerId !== undefined && event.pointerId !== active.pointerId) return
        event.preventDefault()
        const deltaX = event.clientX - active.startX
        const deltaY = event.clientY - active.startY
        const next = active.kind === 'move'
          ? clampWindowGeometry({ x: active.startGeometry.x + deltaX, y: active.startGeometry.y + deltaY, w: active.startGeometry.w, h: active.startGeometry.h })
          : resizeWindowGeometry(active.startGeometry, deltaX, deltaY)
        if (next) queueWindowGeometry(next)
      }

      function finishWindowInteraction(event) {
        const active = interactionRef.current
        if (!active) return
        if (event && event.pointerId !== undefined && active.pointerId !== undefined && event.pointerId !== active.pointerId) return
        interactionRef.current = null
        setInteraction(null)
        if (geometryFrameRef.current) {
          try {
            window.cancelAnimationFrame(geometryFrameRef.current)
          } catch {}
          geometryFrameRef.current = 0
        }
        const pending = pendingGeometryRef.current
        pendingGeometryRef.current = null
        if (pending) applyWindowGeometry(pending)
        try {
          if (active.capture && active.pointerId !== undefined) {
            if (typeof active.capture.hasPointerCapture !== 'function' || active.capture.hasPointerCapture(active.pointerId)) {
              active.capture.releasePointerCapture(active.pointerId)
            }
          }
        } catch {}
        persistWindowGeometry()
      }

      function handleResizeKeyDown(event) {
        const step = event.shiftKey ? 48 : 16
        let deltaX = 0
        let deltaY = 0
        if (event.key === 'ArrowLeft') deltaX = -step
        else if (event.key === 'ArrowRight') deltaX = step
        else if (event.key === 'ArrowUp') deltaY = -step
        else if (event.key === 'ArrowDown') deltaY = step
        else return
        event.preventDefault()
        const current = clampWindowGeometry(store.geometry) || defaultWindowGeometry()
        if (!current) return
        if (applyWindowGeometry(resizeWindowGeometry(current, deltaX, deltaY))) persistWindowGeometry()
      }

      const moveHandlers = {
        onPointerDown: (event) => startWindowInteraction('move', event),
        onPointerMove: moveWindowInteraction,
        onPointerUp: finishWindowInteraction,
        onPointerCancel: finishWindowInteraction,
        onLostPointerCapture: finishWindowInteraction,
      }
      const resizeHandlers = {
        onPointerDown: (event) => startWindowInteraction('resize', event),
        onPointerMove: moveWindowInteraction,
        onPointerUp: finishWindowInteraction,
        onPointerCancel: finishWindowInteraction,
        onLostPointerCapture: finishWindowInteraction,
      }

      function todoRowProps(todo) {
        return {
          key: todo.id,
          todo,
          busy,
          editingAny: editing !== null,
          editing: editing && editing.kind === 'todo' && editing.id === todo.id ? editing : null,
          editError,
          inputRef: editInputRef,
          onPreview: (entry) => openPreview('todo', entry),
          onEdit: (entry) => beginEdit('todo', entry),
          onChangeEdit: changeEditText,
          onKeyDownEdit: handleEditKeyDown,
          onSaveEdit: saveEdit,
          onCancelEdit: cancelEdit,
        }
      }

      function noteRowProps(note) {
        return {
          key: note.id,
          note,
          busy,
          editingAny: editing !== null,
          editing: editing && editing.kind === 'note' && editing.id === note.id ? editing : null,
          editError,
          inputRef: editInputRef,
          onPreview: (entry) => openPreview('note', entry),
          onEdit: (entry) => beginEdit('note', entry),
          onChangeEdit: changeEditText,
          onKeyDownEdit: handleEditKeyDown,
          onSaveEdit: saveEdit,
          onCancelEdit: cancelEdit,
        }
      }

      let body
      if (state.loading && !board) {
        body = h(
          'div',
          { className: 'wb-empty' },
          h('span', { className: 'wb-empty-icon wb-spin' }, h(IconRefresh, { size: 20 })),
          h('p', { className: 'wb-empty-text' }, phrase('state.loading')),
        )
      } else if (state.error && !board) {
        body = h(
          'div',
          { className: 'wb-empty wb-empty-error' },
          h('p', { className: 'wb-empty-text' }, phrase('state.error', { message: state.error })),
          h('button', { type: 'button', className: 'wb-btn wb-btn-quiet', onClick: () => loadBoard(false) }, phrase('state.retry')),
        )
      } else {
        body = h(
          React.Fragment,
          null,
          state.error
            ? h(
                'div',
                { className: 'wb-alert', role: 'alert' },
                h('span', { className: 'wb-alert-text' }, phrase('state.error', { message: state.error })),
                h(
                  'button',
                  { type: 'button', className: 'wb-btn wb-btn-quiet', onClick: () => loadBoard(false) },
                  phrase('state.retry'),
                ),
              )
            : null,
          h(
            'section',
            { className: 'wb-section' },
            h(SectionHead, {
              title: phrase('section.todos'),
              meta: stats.todoTotal ? phrase('count.done', { done: stats.todoDone, total: stats.todoTotal }) : '',
            }),
            todos.length
              ? h('ul', { className: 'wb-list' }, todos.map((todo) => h(TodoRow, todoRowProps(todo))))
              : h('p', { className: 'wb-section-empty' }, phrase('empty.todos')),
          ),
          h(
            'section',
            { className: 'wb-section' },
            h(SectionHead, {
              title: phrase('section.notes'),
              meta: stats.noteTotal ? phrase('count.notes', { total: stats.noteTotal }) : '',
            }),
            notes.length
              ? h('ul', { className: 'wb-list' }, notes.map((note) => h(NoteRow, noteRowProps(note))))
              : h('p', { className: 'wb-section-empty' }, phrase('empty.notes')),
          ),
        )
      }

      const canSubmit = String(draft).trim().length > 0 && state.pending === null
      const resizeLabel = phrase('window.resizeLabel', { width: geometry.w, height: geometry.h })

      const previewOverlay = preview && previewEntry
        ? h(EntryPreview, {
            preview,
            entry: previewEntry,
            busy,
            rootRef: previewRef,
            onClose: closePreview,
            onEdit: () => beginEdit(preview.kind, previewEntry),
            onKeyDown: handlePreviewKeyDown,
          })
        : null

      return h(
        'div',
        {
          ref: panelRef,
          className: panelClass,
          role: 'dialog',
          'aria-modal': 'false',
          'aria-label': phrase('panel.title'),
          'aria-busy': busy ? 'true' : 'false',
          style: {
            left: `${geometry.x}px`,
            top: `${geometry.y}px`,
            width: `${geometry.w}px`,
            height: `${geometry.h}px`,
          },
        },
        h(
          'header',
          { className: 'wb-head', title: phrase('window.dragHint'), ...moveHandlers },
          h('span', { className: 'wb-badge' }, h(IconBoard, { size: 16 })),
          h(
            'div',
            { className: 'wb-head-text' },
            h('div', { className: 'wb-title' }, phrase('panel.title')),
            h(
              'div',
              { className: 'wb-sub', title: phrase('panel.scopeTitle') },
              h(
                'span',
                { className: 'wb-scope' },
                h(IconGlobe, { size: 12 }),
                h('span', null, phrase('panel.scope')),
              ),
              h('span', { className: 'wb-sub-label' }, phrase('panel.hint')),
            ),
          ),
          h(
            'div',
            { className: 'wb-head-actions' },
            h('span', { className: 'wb-grip', 'aria-hidden': 'true' }),
            h(
              'button',
              {
                type: 'button',
                className: `wb-icon-btn${state.loading ? ' wb-spin' : ''}`,
                title: phrase('action.refresh'),
                'aria-label': phrase('action.refresh'),
                onClick: () => loadBoard(false),
              },
              h(IconRefresh, { size: 15 }),
            ),
            h(
              'button',
              { type: 'button', className: 'wb-icon-btn', title: phrase('action.close'), 'aria-label': phrase('action.close'), onClick: closePanel },
              h(IconClose, { size: 15 }),
            ),
          ),
        ),
        h('div', { className: 'wb-body' }, body),
        h(
          'div',
          { className: 'wb-composer' },
          h('textarea', {
            ref: inputRef,
            className: 'wb-input',
            rows: 2,
            placeholder: phrase('placeholder'),
            value: draft,
            disabled: busy,
            onChange: (event) => setDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.nativeEvent && event.nativeEvent.isComposing) return
              if (event.keyCode === 229) return
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                addTodo()
              }
            },
          }),
          h(
            'div',
            { className: 'wb-composer-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'wb-btn wb-btn-primary',
                disabled: !canSubmit,
                onClick: addTodo,
              },
              h(IconPlus, { size: 14 }),
              h('span', null, phrase('action.addTodo')),
            ),
            h(
              'button',
              { type: 'button', className: 'wb-btn', disabled: !canSubmit, onClick: addNote },
              h(IconNote, { size: 14 }),
              h('span', null, phrase('action.addNote')),
            ),
          ),
        ),
        h(
          'footer',
          { className: 'wb-foot' },
          h(
            'span',
            {
              className: 'wb-foot-hint',
              title: state.workspace && state.workspace.path
                ? phrase('origin.title', { path: state.workspace.path })
                : phrase('composer.originNone'),
            },
            busy
              ? phrase('state.pending')
              : state.workspace
                ? phrase('composer.origin', { name: state.workspace.name || state.workspace.path })
                : phrase('composer.originNone'),
          ),
          h(
            'span',
            { className: 'wb-foot-time' },
            board && board.updatedAt ? phrase('panel.updated', { time: formatTime(board.updatedAt) }) : '',
          ),
        ),
        interaction === 'resize'
          ? h('div', { className: 'wb-size-chip', 'aria-hidden': 'true' }, phrase('window.size', { width: geometry.w, height: geometry.h }))
          : null,
        h(
          'button',
          {
            type: 'button',
            className: 'wb-resize',
            title: phrase('window.resizeTitle'),
            'aria-label': resizeLabel,
            ...resizeHandlers,
            onKeyDown: handleResizeKeyDown,
          },
          h(IconResize, { size: 13 }),
        ),
        previewOverlay,
      )
    }

    /* ---------------------------------------------------------------- *
     * Styles
     * ---------------------------------------------------------------- */

    const CSS = `
.wb-trigger,.wb-panel{--wb-accent:var(--dsw-alias-button-info-fill,#4176e6)}
.wb-trigger{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;text-align:left}
.wb-trigger:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.wb-trigger:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--wb-accent));outline-offset:-2px}
.wb-trigger-icon{display:flex;align-items:center;justify-content:center;width:18px;height:18px;color:var(--dsw-alias-label-secondary)}
.wb-trigger-on .wb-trigger-icon{color:var(--wb-accent)}
.wb-trigger-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px}
.wb-trigger-dot{width:5px;height:5px;border-radius:50%;background:var(--wb-accent)}
.wb-panel{box-sizing:border-box;position:fixed;z-index:8900;display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary);box-shadow:0 18px 48px rgba(15,20,45,.16),0 2px 10px rgba(15,20,45,.06);font:inherit;font-size:12.5px;pointer-events:auto;overflow:hidden;animation:wb-in .18s cubic-bezier(.2,.8,.2,1);transition:box-shadow .16s ease,border-color .16s ease}
.wb-panel-moving{box-shadow:0 28px 72px rgba(15,20,45,.26),0 4px 16px rgba(15,20,45,.12)}
.wb-panel-resizing{border-color:color-mix(in srgb,var(--wb-accent) 55%,var(--dsw-alias-border-l1));box-shadow:0 22px 60px rgba(15,20,45,.22),0 2px 10px rgba(15,20,45,.08)}
.wb-panel-closing{pointer-events:none;animation:wb-out .14s ease-in forwards}
@keyframes wb-in{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}
@keyframes wb-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(6px) scale(.975)}}
.wb-head{display:flex;align-items:center;gap:10px;padding:12px 12px 11px;border-bottom:1px solid var(--dsw-alias-border-l1);background:linear-gradient(180deg,color-mix(in srgb,var(--wb-accent) 8%,transparent),transparent);cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none}
.wb-head,.wb-composer,.wb-foot{flex:0 0 auto}
.wb-panel-moving .wb-head{cursor:grabbing}
.wb-badge{display:flex;align-items:center;justify-content:center;flex:0 0 auto;width:30px;height:30px;border-radius:9px;color:var(--dsw-alias-label-primary-foreground);background:linear-gradient(140deg,var(--wb-accent),color-mix(in srgb,var(--wb-accent) 78%,#000));box-shadow:0 4px 12px color-mix(in srgb,var(--wb-accent) 30%,transparent)}
.wb-head-text{flex:1 1 auto;min-width:0}
.wb-title{font-size:13px;font-weight:650;letter-spacing:.1px;line-height:1.25}
.wb-sub{display:flex;align-items:center;gap:5px;margin-top:2px;font-size:11px;color:var(--dsw-alias-label-secondary);min-width:0}
.wb-scope{display:inline-flex;align-items:center;gap:3px;flex:0 0 auto;padding:1px 6px 1px 5px;border-radius:999px;background:color-mix(in srgb,var(--wb-accent) 12%,transparent);color:var(--dsw-alias-label-primary);font-size:10px;font-weight:650;line-height:1.5}
.wb-sub-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wb-head-actions{display:flex;align-items:center;gap:2px;flex:0 0 auto}
.wb-grip{flex:0 0 auto;width:8px;height:16px;margin-right:1px;border-radius:3px;background-image:radial-gradient(circle,currentColor 1px,transparent 1.2px);background-size:4px 4px;color:var(--dsw-alias-label-secondary);opacity:.4;pointer-events:none;transition:opacity .12s ease}
.wb-head:hover .wb-grip,.wb-panel-moving .wb-grip{opacity:.75}
.wb-icon-btn{display:flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.wb-icon-btn:not(:disabled):hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.wb-icon-btn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--wb-accent));outline-offset:-2px}
.wb-icon-btn:disabled{opacity:.4;cursor:default}
.wb-spin svg{animation:wb-spin .9s linear infinite}
@keyframes wb-spin{to{transform:rotate(360deg)}}
.wb-body{flex:1 1 auto;min-height:64px;padding:10px 12px 2px;overflow:auto;overscroll-behavior:contain}
.wb-section{margin-bottom:12px}
.wb-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:2px 0 6px}
.wb-section-title{font-size:11px;font-weight:650;letter-spacing:.4px;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.wb-section-meta{font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.85}
.wb-section-empty{margin:0 0 4px;padding:6px 0 8px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);opacity:.9}
.wb-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.wb-todo{display:flex;align-items:flex-start;gap:9px;padding:6px 6px 6px 4px;border-radius:8px}
.wb-todo:hover,.wb-todo-editing{background:var(--dsw-alias-bg-layer-2)}
.wb-check{display:flex;align-items:center;justify-content:center;flex:0 0 auto;width:17px;height:17px;margin-top:1px;padding:0;border:1.6px solid var(--dsw-alias-border-l4);border-radius:5.5px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary-foreground);cursor:pointer;transition:background .12s ease,border-color .12s ease}
.wb-check:hover{border-color:var(--dsw-alias-button-primary-fill)}
.wb-check:disabled{cursor:default;opacity:.6}
.wb-check:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--wb-accent));outline-offset:2px}
.wb-check-on{background:var(--dsw-alias-button-primary-fill);border-color:var(--dsw-alias-button-primary-fill)}
.wb-todo-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px}
.wb-text-trigger{display:block;width:100%;min-width:0;margin:0;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.wb-text-trigger:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--wb-accent));outline-offset:2px}
.wb-text-trigger:disabled{cursor:default}
.wb-text-trigger:not(:disabled):hover .wb-todo-text,.wb-text-trigger:not(:disabled):hover .wb-note-text{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:2px}
.wb-todo-done .wb-text-trigger:not(:disabled):hover .wb-todo-text{text-decoration-line:underline line-through}
.wb-todo-text{display:block;width:100%;min-width:0;font-size:12.5px;line-height:1.45;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wb-todo-done .wb-todo-text{color:var(--dsw-alias-label-secondary);text-decoration:line-through;text-decoration-thickness:1px;opacity:.72}
.wb-meta{display:flex;align-items:center;gap:6px;min-width:0;line-height:1.3;color:var(--dsw-alias-label-secondary)}
.wb-origin{display:inline-flex;align-items:center;gap:3px;max-width:190px;min-width:0;padding:1px 6px 1px 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);font-size:10px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.wb-origin svg{flex:0 0 auto;opacity:.8}
.wb-origin-prefix{flex:0 0 auto;opacity:.72}
.wb-origin-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wb-origin-none{border:1px dashed var(--dsw-alias-border-l1);background:transparent;font-style:italic}
.wb-meta-sep{flex:0 0 auto;opacity:.55}
.wb-meta-time{flex:0 0 auto;font-size:10px;opacity:.82;white-space:nowrap}
.wb-row-tools{display:flex;align-items:center;gap:1px;flex:0 0 auto;opacity:0;transition:opacity .12s ease}
.wb-row-tool{flex:0 0 auto}
.wb-todo:hover .wb-row-tools,.wb-note:hover .wb-row-tools,.wb-row-tools:focus-within{opacity:1}
@media (hover:none){.wb-row-tools{opacity:1}}
.wb-note{display:flex;align-items:flex-start;gap:8px;padding:7px 8px;border:1px solid var(--dsw-alias-border-l1);border-left:2px solid var(--wb-accent);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.wb-note-body{flex:1 1 auto;min-width:0}
.wb-note-text{display:-webkit-box;width:100%;min-width:0;max-height:6em;font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:4}
.wb-note .wb-meta{margin-top:4px}
.wb-edit{display:flex;flex-direction:column;gap:6px;min-width:0}
.wb-edit-input{box-sizing:border-box;width:100%;min-height:68px;max-height:220px;padding:7px 9px;border:1px solid var(--dsw-alias-border-l4);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:1.5;resize:vertical;outline:none}
.wb-edit-input:focus{border-color:var(--wb-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--wb-accent) 18%,transparent)}
.wb-edit-input:disabled{opacity:.6}
.wb-edit-foot{display:flex;align-items:center;justify-content:space-between;gap:6px 8px;flex-wrap:wrap}
.wb-edit-note{flex:1 1 130px;min-width:0;font-size:10px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.wb-edit-error{color:var(--dsw-alias-state-warn-primary,var(--dsw-alias-label-primary));overflow-wrap:anywhere}
.wb-edit-actions{display:flex;align-items:center;gap:5px;flex:0 0 auto;margin-left:auto}
.wb-edit-count{font-size:10px;line-height:1.4;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);margin-right:2px}
.wb-alert{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin:0 0 8px;padding:6px 8px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b8860b) 35%,var(--dsw-alias-border-l1));border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b8860b) 7%,transparent);font-size:11px;line-height:1.5}
.wb-alert-text{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.wb-alert .wb-btn{flex:0 0 auto;height:22px;padding:0 7px;font-size:10.5px}
.wb-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:26px 18px 30px;text-align:center}
.wb-empty-icon{display:flex;color:var(--wb-accent);opacity:.85}
.wb-empty-text{margin:0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);max-width:250px}
.wb-empty-error .wb-empty-text{color:var(--dsw-alias-state-warn-primary,var(--dsw-alias-label-primary))}
.wb-composer{padding:9px 12px 10px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1,#fff)}
.wb-input{box-sizing:border-box;width:100%;min-height:52px;max-height:120px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:inherit;font:inherit;font-size:12.5px;line-height:1.5;resize:none;outline:none}
.wb-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}
.wb-input:focus{border-color:var(--wb-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--wb-accent) 18%,transparent)}
.wb-input:disabled{opacity:.6}
.wb-composer-actions{display:flex;align-items:center;gap:6px;margin-top:8px}
.wb-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:27px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:11.5px;cursor:pointer}
.wb-btn:not(:disabled):hover{background:var(--dsw-alias-bg-layer-2)}
.wb-btn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--wb-accent));outline-offset:-2px}
.wb-btn:disabled{opacity:.45;cursor:default}
.wb-btn-primary{border-color:var(--dsw-alias-button-primary-fill);background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.wb-btn-primary:not(:disabled):hover{background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}
.wb-btn-quiet{color:var(--dsw-alias-label-secondary)}
.wb-btn-small{height:24px;padding:0 8px;gap:4px;border-radius:7px;font-size:10.5px}
.wb-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 28px 9px 12px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.wb-foot-hint{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wb-foot-time{flex:0 0 auto;opacity:.8}
.wb-preview{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;min-width:0;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary);animation:wb-preview-in .16s cubic-bezier(.2,.8,.2,1)}
.wb-preview:focus{outline:none}
@keyframes wb-preview-in{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.wb-preview-head{display:flex;align-items:flex-start;gap:8px;flex:0 0 auto;padding:12px 12px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);background:linear-gradient(180deg,color-mix(in srgb,var(--wb-accent) 8%,transparent),transparent)}
.wb-preview-heading{flex:1 1 auto;min-width:0}
.wb-preview-title{font-size:13px;font-weight:650;letter-spacing:.1px;line-height:1.3}
.wb-preview-sub{margin-top:2px;font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wb-preview-actions{display:flex;align-items:center;gap:4px;flex:0 0 auto}
.wb-preview-body{flex:1 1 auto;min-height:60px;padding:12px 13px 16px;overflow:auto;overscroll-behavior:contain}
.wb-preview-text{font-size:13px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary)}
.wb-preview-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:0 0 auto;padding:8px 12px 10px;border-top:1px solid var(--dsw-alias-border-l1)}
.wb-preview-count{flex:0 0 auto;font-size:10px;line-height:1.4;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);opacity:.9}
.wb-resize{position:absolute;right:2px;bottom:2px;z-index:3;display:flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);opacity:.55;cursor:nwse-resize;touch-action:none;transition:opacity .12s ease,background .12s ease,color .12s ease}
.wb-resize:hover,.wb-resize:focus-visible,.wb-panel-resizing .wb-resize{opacity:1;background:color-mix(in srgb,var(--wb-accent) 14%,transparent);color:var(--wb-accent)}
.wb-resize:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--wb-accent));outline-offset:-2px}
.wb-size-chip{position:absolute;right:10px;bottom:31px;z-index:4;padding:2px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:10.5px;font-variant-numeric:tabular-nums;line-height:1.5;box-shadow:0 4px 12px rgba(15,20,45,.12);pointer-events:none}
@media (prefers-reduced-motion:reduce){.wb-panel,.wb-panel-closing,.wb-preview{animation-duration:1ms}.wb-panel{transition:none}.wb-row-tools{transition:none}}
`

    return {
      inject: ['slots'],
      apply(ctx) {
        hydrateWindowGeometry()
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.workspaceBoard = '1'
          style.textContent = CSS
          document.head.appendChild(style)
          return () => {
            style.remove()
          }
        })

        ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register(
            {
              name: 'sidebar.footer.action',
              id: 'workspace-board.trigger',
              order: 30,
              label: phrase('trigger'),
            },
            WorkspaceBoardTrigger,
          ),
        )

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'workspace-board.panel',
              order: 45,
            },
            WorkspaceBoardPanel,
          ),
        )

        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.header.utilities',
              id: 'workspace-board.bridge',
              order: 45,
            },
            SessionBridge,
          ),
        )
      },
    }
  },
})
