// The Focus feature's worker side: reads this Orca's workspaces through the plugin API and paired
// environments through `remote`, keeps the list, pushes it to open panels and colors the status
// bar item. All decisions live in model.ts.
import type { OrcaWorkerApi } from 'orca/worker'
import {
  acknowledge,
  advanceFinished,
  advanceSeen,
  allItems,
  buildSnapshot,
  groupByAge,
  QUIET_ROW_CAP,
  isBotWorkspace,
  KEEP_UNTIL_DISMISSED,
  liveStatus,
  LOCAL_ENV,
  localName,
  matchesQuery,
  newlyDone,
  parseEnvLabels,
  reconcileCompletions,
  watchedItems,
  type AgentRow,
  type CompletionState,
  type EnvMeta,
  type FinishedMemory,
  type FocusItem,
  type FocusSnapshot,
  type LiveStatus,
  type SeenMemory,
  type Source,
  type WorkspaceRow
} from './model'
import { hostname } from 'node:os'
import { DEFAULT_MASCOTS, mascotByName, parseMascots, type AvatarSource } from './avatar'
import {
  localActivityFromPs, resolveCli, resolveTerminal, runCli, selectorOf,
  type CliRun, type PairedSource, type RemoteRead, type RemoteSource
} from './remote'
import { closeReply, closeTarget, createCloser, type CloseTarget } from './close'
import '../protocol'

function thisMachine(): string {
  try {
    return localName(process.platform, hostname())
  } catch {
    return localName(process.platform)
  }
}
const LOCAL_NAME = thisMachine()

export const STATUS_BAR_ID = 'focus'
const STATE_KEY = 'focus.state'
const PINS_KEY = 'focus.pins'
const SNAPSHOT_KEY = 'focus.snapshot'
/**
 * This machine is refreshed by Orca's events (agent status, workspace changed, created,
 * removed), but closing a terminal sends none (checked on Orca 1.4.304: a terminal created and closed in a
 * workspace produced no event), and a paired server's events never reach a plugin. So once a minute the paired
 * servers are enumerated through the CLI. User actions can recheck a single host in between.
 */
const HEARTBEAT_MS = 60_000
const HOST_CACHE_MS = 15_000
const DEBOUNCE_MS = 100

type Stored = {
  seen: SeenMemory
  done: string[]
  input?: string[]
  busy?: string[]
  finished?: FinishedMemory
  completions?: CompletionState
}

type Settings = {
  seenLingerMinutes: number
  statusBarShortcuts: number
  environments: string
  pairedEnvironments: boolean
  notifyOnDone: boolean
  notifyOnInput: boolean
  orcaCli: string
  botMascots: string
}

function count(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

async function readSettings(orca: OrcaWorkerApi): Promise<Settings> {
  const all = await orca.settings.get()
  return {
    seenLingerMinutes: count(all.seenLingerMinutes, KEEP_UNTIL_DISMISSED),
    statusBarShortcuts: Math.min(JUMP_BUTTONS, Math.floor(count(all.statusBarShortcuts, JUMP_BUTTONS))),
    environments: typeof all.environments === 'string' ? all.environments : '',
    pairedEnvironments: all.pairedEnvironments !== false,
    notifyOnDone: all.notifyOnDone === true,
    notifyOnInput: all.notifyOnInput === true,
    orcaCli: typeof all.orcaCli === 'string' ? all.orcaCli.trim() : '',
    botMascots: typeof all.botMascots === 'string' ? all.botMascots : DEFAULT_MASCOTS
  }
}

/** The agents of a workspace, or null when Orca could not say. */
async function agentsOf(orca: OrcaWorkerApi, workspaceId: string): Promise<AgentRow[] | null> {
  try {
    const answer = await orca.host.call('agents.list', { workspaceId })
    return answer.agents as AgentRow[]
  } catch {
    return null
  }
}

/** Ids of the projects hidden in Orca's sidebar; none when this Orca cannot list projects. */
async function hiddenProjects(orca: OrcaWorkerApi): Promise<Set<string>> {
  try {
    const answer = await orca.host.call('project.list', {})
    return new Set(answer.projects.filter((p) => p.hidden).map((p) => p.id))
  } catch {
    return new Set()
  }
}

const TOOLTIP_ROWS = 12

/** `방금`, `5분`, `3시간`, `2일`: how long ago, for a tooltip line. */
export function ago(since: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - since) / 60_000))
  if (minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}시간`
  return `${Math.floor(minutes / 60 / 24)}일`
}

/** The rows that need a look, in the tooltip's order: waiting, finished and not opened, then working. */
export function attentionRows(snapshot: FocusSnapshot): FocusItem[] {
  const order = ['input', 'done', 'working']
  return watchedItems(snapshot)
    .filter((i) => order.includes(i.status))
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.since - a.since)
}

/** Number of shortcut slots declared in orca-plugin.json. */
export const JUMP_BUTTONS = 3

/** A button's text: a mark for the status and a short title, e.g. `● server-task`. */
export function jumpText(item: FocusItem): string {
  const mark = item.status === 'input' ? '!' : item.status === 'done' ? '✓' : '●'
  const title = [...(item.location || item.name || item.title)]
  return `${mark} ${title.length > 14 ? `${title.slice(0, 13).join('')}…` : title.join('')}`
}

export function tooltipText(snapshot: FocusSnapshot, now: number): string {
  const names = new Map(snapshot.environments.map((s) => [s.id, s.name]))
  const rows = attentionRows(snapshot)
  const lines = rows.slice(0, TOOLTIP_ROWS).map((i) => {
    const where = i.bot ? '봇' : (names.get(i.env) ?? i.env)
    return `• ${where} · ${i.title}${i.location ? ` (${i.location})` : ''}${i.jobs.length > 1 ? ` (${i.jobs.length}개)` : ''}${i.since > 0 ? ` · ${ago(i.since, now)}` : ''}`
  })
  if (rows.length > TOOLTIP_ROWS) lines.push(`• 외 ${rows.length - TOOLTIP_ROWS}개`)
  return lines.length ? lines.join('\n') : '확인할 것 없음'
}

export function statusBarText(counts: Record<LiveStatus, number>, tooltip: string): {
  text: string
  tone: 'neutral' | 'accent' | 'success' | 'warning'
  tooltip: string
} {
  const parts: string[] = []
  if (counts.working) parts.push(`작업 ${counts.working}`)
  if (counts.input) parts.push(`기다림 ${counts.input}`)
  if (counts.done) parts.push(`완료 ${counts.done}`)
  const tone = counts.input ? 'warning' : counts.done ? 'success' : counts.working ? 'accent' : 'neutral'
  return { text: parts.length ? `Focus ● ${parts.join(' · ')}` : 'Focus', tone, tooltip }
}

const NO_REMOTE: RemoteRead = { envs: [], sources: [] }

export function activateFocus(orca: OrcaWorkerApi, deps: {
  remote?: RemoteSource
  avatars?: AvatarSource
  activity?: () => Promise<unknown>
  now?: () => number
  terminalCli?: CliRun
} = {}): { dispose(): void } {
  const clock = deps.now ?? Date.now
  const closeTargets = new Map<string, CloseTarget>()
  const closer = createCloser((id) => closeTargets.get(id), clock, deps.terminalCli)
  let snapshot: FocusSnapshot | null = null
  let cacheNeedsUpdate = false
  let quietOverflow: FocusItem[] | undefined
  let previousDone = new Set<string>()
  let previousInput = new Set<string>()
  let previousBusy = new Set<string>()
  let completions: CompletionState = { sequence: 0, rows: {} }
  const pendingSeen = new Map<string, number>()
  // Opening a completed task expresses intent to return to it. Bulk cleanup never does.
  const pendingOpened = new Map<string, number>()
  const pendingDismissals = new Map<string, number>()
  let seen: SeenMemory = {}
  let finished: FinishedMemory = {}
  let pins: string[] = []
  let loading: Promise<void> | undefined
  let savedState = ''
  /** The workspace Orca shows now; undefined until Orca says. */
  let focused: string | null | undefined
  let remote: RemoteRead = NO_REMOTE
  let listedPaired = new Set<string>()
  let byId = new Map<string, Source>()
  let navigation: string | undefined
  const opening = new Map<string, Promise<boolean>>()
  let remoteRead = false
  let remoteRunning: Promise<void> | null = null
  const readingHosts = new Set<string>()
  const checkedAt = new Map<string, number>()
  let running: Promise<FocusSnapshot> | null = null
  let again = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  // Panel requests and the first workspace event can arrive together during a restart.
  function load(): Promise<void> {
    return (loading ??= readStoredState().catch((error) => {
      loading = undefined
      throw error
    }))
  }

  async function readStoredState(): Promise<void> {
    const [state, cached, storedPins] = await Promise.all([
      orca.storage.get(STATE_KEY), orca.storage.get(SNAPSHOT_KEY), orca.storage.get(PINS_KEY)
    ])
    const stored = state as Stored | null
    if (stored) {
      savedState = JSON.stringify(stored)
      seen = stored.seen ?? {}
      previousDone = new Set(stored.done ?? [])
      previousInput = new Set(stored.input ?? [])
      previousBusy = new Set(stored.busy ?? [])
      finished = stored.finished ?? {}
      completions = stored.completions ?? completions
    }
    // The snapshot of the last run, so a restarted worker has something to show until its first read.
    const storedSnapshot = cached as FocusSnapshot | null
    if (storedSnapshot && Array.isArray(storedSnapshot.environments)) {
      const now = clock()
      const environments = storedSnapshot.environments.map((s) => groupByAge(s, now))
      cacheNeedsUpdate = JSON.stringify(environments) !== JSON.stringify(storedSnapshot.environments)
      snapshot ??= { ...storedSnapshot, environments }
    }
    if (Array.isArray(storedPins)) pins = storedPins.filter((p): p is string => typeof p === 'string')
  }

  /** One read of the paired environments at a time; a failed read keeps their names and says why. */
  function readRemote(): Promise<void> {
    remoteRunning ??= (async () => {
      try {
        await load()
        const settings = await readSettings(orca)
        if (!deps.remote || !settings.pairedEnvironments) {
          remote = NO_REMOTE
          return
        }
        remote = await deps.remote.read(settings.orcaCli)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        orca.log(`focus: paired environments not read: ${message}`)
        const known = remote.envs.length ? remote.envs : snapshot?.environments.filter((s) => !s.here) ?? []
        remote = { envs: known.map(({ id, name }) => ({ id, name, error: message })), sources: [] }
      } finally {
        remoteRead = true
        checkedAt.clear()
        for (const env of remote.envs) checkedAt.set(env.id, clock())
        remoteRunning = null
      }
    })()
    return remoteRunning
  }

  /** Refresh an existing host on demand. Only a full inventory can add or remove rows. */
  async function refreshHost(id: string): Promise<void> {
    if (!deps.remote?.readActivity || readingHosts.has(id) || remoteRunning || !remoteRead || disposed) return
    if (!remote.envs.some((e) => e.id === id && !e.error)) return
    const last = checkedAt.get(id)
    if (last !== undefined && clock() - last < HOST_CACHE_MS) return
    const before = remote
    readingHosts.add(id)
    checkedAt.set(id, clock())
    try {
      const settings = await readSettings(orca)
      if (!settings.pairedEnvironments || disposed || remoteRunning || remote !== before) return
      const batch = await deps.remote.readActivity(id, settings.orcaCli).then(localActivityFromPs).catch(() => null)
      if (!batch?.size || disposed || remoteRunning || remote !== before) return
      let changed = false
      before.sources = before.sources.map((source) => {
        if (source.env !== id) return source
        const next = batch.get(selectorOf(id, source.ws.id))
        if (!next || next.worktreeId !== source.worktreeId) return source
        const { status, ...activity } = next
        const updated = { ...source, ...activity, ws: { ...source.ws, status } }
        if (JSON.stringify(updated) === JSON.stringify(source)) return source
        changed = true
        return updated
      })
      if (changed) await refresh()
    } finally {
      readingHosts.delete(id)
    }
  }

  function recheck(id: string): void {
    void refreshHost(id).catch((error) => orca.log(`focus host refresh failed: ${String(error)}`))
  }

  async function localSources(): Promise<Source[]> {
    const [metadata, hidden, activity] = await Promise.all([
      orca.host.call('workspace.list', { includeStatus: !deps.activity }),
      hiddenProjects(orca),
      deps.activity?.().then(localActivityFromPs).catch(() => undefined)
    ])
    // A truncated batch must not make a workspace look idle. Ask the host for missing statuses.
    const list = deps.activity && metadata.workspaces.some((ws) => !activity?.has(ws.id))
      ? await orca.host.call('workspace.list', { includeStatus: true })
      : metadata
    // Prefer Orca's native open if this version actually lists a host-qualified paired id.
    listedPaired = new Set(list.workspaces.filter((ws) => ws.hostId?.startsWith('runtime:') &&
      ws.id.startsWith(`${ws.hostId}|`)).map((ws) => ws.id))
    const rows = (list.workspaces as WorkspaceRow[]).filter((ws) => !ws.hostId?.startsWith('runtime:') || !deps.remote)

    // Ask for agents only where something may be going on.
    const candidates = rows.filter(
      (ws) => !activity?.has(ws.id) && (
        isBotWorkspace(ws) || seen[ws.id] !== undefined ||
        ws.status?.unread ||
        ws.status?.state === 'working' ||
        ws.status?.state === 'permission' ||
        ws.status?.state === 'done')
    )
    const agents = new Map<string, AgentRow[] | null>()
    await Promise.all(candidates.map(async (ws) => agents.set(ws.id, await agentsOf(orca, ws.id))))

    return Promise.all(
      rows.map(async (ws) => {
        const bot = isBotWorkspace(ws)
        const batch = activity?.get(ws.id)
        return {
          env: LOCAL_ENV,
          ws: batch ? { ...ws, status: batch.status } : ws,
          worktreeId: batch?.worktreeId,
          isMainWorktree: batch?.isMainWorktree,
          agents: batch?.agents ?? agents.get(ws.id) ?? [],
          agentsKnown: batch?.agentsKnown ?? (agents.get(ws.id) != null),
          bot,
          botName: batch?.botName,
          conflictingTitle: batch?.conflictingTitle,
          hidden: !!ws.projectId && hidden.has(ws.projectId),
          avatar: bot && deps.avatars ? await deps.avatars.of(ws.path) : null
        }
      })
    )
  }

  async function refreshOnce(): Promise<FocusSnapshot> {
    await load()
    // A cached snapshot stays available during startup. A cold panel gets the local preview below.
    if (!remoteRead && snapshot && !snapshot.loadingPaired) await readRemote()
    const settings = await readSettings(orca)
    const now = clock()
    const mascots = parseMascots(settings.botMascots)
    // A bot on this machine names its own mascot (bot.json); the others get one from the name table.
    const sources = [...(await localSources()), ...remote.sources].map((s) =>
      s.bot && !s.avatar ? { ...s, avatar: mascotByName(mascots, s.ws.name) } : s
    )
    const envs: EnvMeta[] = [{ id: LOCAL_ENV, name: LOCAL_ENV, error: null }, ...remote.envs]

    const raw = new Map<string, LiveStatus | null>()
    for (const source of sources) raw.set(source.ws.id, liveStatus(source.ws, source.agents, source.agentsKnown, source.bot))
    const options = { labels: parseEnvLabels(settings.environments), localName: LOCAL_NAME }
    // The cold local list is fully interactive. Preserve unseen remote state until its read lands.
    const loadingPaired = !remoteRead
    const unreadable = (id: string) => loadingPaired ? !raw.has(id) :
      remote.envs.some((env) => env.error && id.startsWith(`${env.id} `))
    ;({ finished, busy: previousBusy } = advanceFinished(previousBusy, raw, finished, now, unreadable))
    // A workspace whose terminals are all closed (the agent was left with `exit` and the terminal
    // closed) has nothing left to look at: its finished mark goes.
    for (const source of sources) if (!source.bot && source.ws.status?.terminalCount === 0) finished = acknowledge(finished, source.ws.id)
    const opened = new Set<string>()
    for (const [id, token] of pendingOpened) {
      const row = completions.rows[id]
      // Orca can clear unread before workspace.open returns. A newer completion still wins.
      if (row && (row.token !== token || row.acknowledged)) continue
      pendingSeen.set(id, token)
      opened.add(id)
    }
    pendingOpened.clear()
    const result = reconcileCompletions(sources, raw, finished, completions, pendingSeen, unreadable)
    const { live } = result
    finished = result.remaining
    completions = result.completions
    pendingSeen.clear()
    const manual = settings.seenLingerMinutes === KEEP_UNTIL_DISMISSED
    seen = advanceSeen(manual ? opened : previousDone, live, seen, now, settings.seenLingerMinutes, unreadable)
    for (const { ws, bot } of sources) if (!bot && ws.status?.terminalCount === 0) delete seen[ws.id]
    for (const [id, at] of pendingDismissals) if (seen[id] === at) delete seen[id]
    pendingDismissals.clear()

    const overflow: FocusItem[] = []
    const next = buildSnapshot({
      previous: snapshot,
      quietOverflow: overflow,
      envs,
      sources,
      live,
      seen,
      finished,
      pins,
      focused: focused ?? null,
      options,
      now
    })

    if (loadingPaired) next.loadingPaired = true
    const items = allItems(next)
    byId = new Map(sources.map((s) => [s.ws.id, s]))
    const names = new Map(next.environments.map((s) => [s.id, s.name]))
    closeTargets.clear()
    for (const item of [...items, ...overflow]) {
      if (item.status === 'done') item.completion = completions.rows[item.id]?.token
      const source = byId.get(item.id)
      if (!source || item.bot) continue
      const target = closeTarget(source, names.get(item.env) ?? item.env, item.title, settings.orcaCli)
      if (target) {
        closeTargets.set(item.id, target)
        item.canClose = true
      }
    }
    const watched = watchedItems(next)
    const justInput = settings.notifyOnInput ? watched.filter((i) => i.status === 'input' && !previousInput.has(i.id)) : []
    const justDone = settings.notifyOnDone ? newlyDone(previousDone, watched) : []
    if (justInput.length || justDone.length) {
      await Promise.allSettled(
        [...justInput, ...justDone].slice(0, 3).map((item) =>
          orca.host.call('notifications.show', {
            title: item.status === 'input' ? `${item.name} needs your input` : `${item.name} finished`,
            body: [names.get(item.env), item.location || item.project, item.summary].filter(Boolean).join(' · ')
          })
        )
      )
    }
    // A failed read isn't a transition. Keep tracking all rows even when alerts are off or a bot is folded.
    const remember = (previous: Set<string>, status: 'input' | 'done') =>
      new Set([...previous].filter(unreadable).concat(items.filter((i) => i.status === status).map((i) => i.id)))
    previousInput = remember(previousInput, 'input')
    previousDone = remember(previousDone, 'done')
    const state = { seen, done: [...previousDone], input: [...previousInput], busy: [...previousBusy], finished, completions }
    const serialized = JSON.stringify(state)
    if (savedState !== serialized) {
      await orca.storage.set(STATE_KEY, state)
      savedState = serialized
    }
    const overflowChanged = quietOverflow !== undefined && JSON.stringify(quietOverflow) !== JSON.stringify(overflow)
    quietOverflow = overflow
    await publish(next, settings.statusBarShortcuts, overflowChanged)
    return next
  }

  /** What the status bar shows now; it is redrawn only when this changes. */
  let lastBar = ''

  async function publish(next: FocusSnapshot, shortcutLimit: number, overflowChanged: boolean): Promise<void> {
    const changed = JSON.stringify({ ...next, generatedAt: 0 }) !== JSON.stringify({ ...snapshot, generatedAt: 0 })
    snapshot = next
    if ((changed || cacheNeedsUpdate) && !next.loadingPaired) {
      cacheNeedsUpdate = false
      void Promise.resolve(orca.storage.set(SNAPSHOT_KEY, next)).catch(() => { cacheNeedsUpdate = true })
    }
    if (changed || overflowChanged) orca.panels.post('focus.changed', next)
    // The panel snapshot survives a restart. Host buttons, command targets, ages and the
    // user's shortcut limit can all change independently of that snapshot.
    await updateJumpButtons(next, shortcutLimit)
    const bar = statusBarText(next.counts, tooltipText(next, next.generatedAt))
    const shown = JSON.stringify(bar)
    if (shown === lastBar) return
    lastBar = shown
    await orca.host.call('statusBar.update', { id: STATUS_BAR_ID, ...bar, visible: true }).catch(() => {
      lastBar = ''
    })
  }

  /** The workspaces the status bar buttons go to, most urgent first. */
  const targets: (FocusItem | undefined)[] = []
  const lastJumps: (string | undefined)[] = []

  /** Resolve from the worker's current inventory, never a path, host or tab supplied by the panel. */
  function destination(item: FocusItem): string | PairedSource | null {
    if (item.env === LOCAL_ENV) return item.id
    const selector = selectorOf(item.env, item.id)
    if (selector.startsWith('folder:')) return selector
    const source = remote.sources.find((s) => s.env === item.env && s.ws.id === item.id)
    if (!source?.worktreeId) return null
    const qualified = `${source.ws.hostId}|${source.worktreeId}`
    if (listedPaired.has(qualified) && (source.ws.status?.terminalCount || !deps.remote?.open)) return qualified
    return deps.remote?.open ? source : null
  }

  async function updateJumpButtons(next: FocusSnapshot, limit: number): Promise<void> {
    const rows = attentionRows(next).filter((item) => destination(item) !== null).slice(0, limit)
    const names = new Map(next.environments.map((s) => [s.id, s.name]))
    await Promise.all(
      Array.from({ length: JUMP_BUTTONS }, async (_, n) => {
        const t = rows[n]
        const id = `${STATUS_BAR_ID}-${n + 1}`
        const button = t
          ? {
              id,
              text: jumpText(t),
              tone: t.status === 'input' ? 'warning' : t.status === 'done' ? 'success' : 'accent',
              tooltip: [names.get(t.env) ?? t.env, t.title, t.location].filter(Boolean).join(' · '),
              visible: true
            } as const
          : { id, visible: false }
        const shown = JSON.stringify(button)
        try {
          if (shown !== lastJumps[n]) await orca.host.call('statusBar.update', button)
          lastJumps[n] = shown
          // Two identically named workspaces can trade places without changing the label.
          targets[n] = t
        } catch {
          // Don't send a click to the wrong row. Retry just this slot on the next refresh.
          lastJumps[n] = undefined
          targets[n] = undefined
        }
      })
    )
  }

  async function openLocal(workspaceId: string, current: () => boolean): Promise<boolean> {
    // On a cold click the panel may still be showing a saved snapshot.
    const source = byId.get(workspaceId) ?? (await localSources()).find((s) => s.ws.id === workspaceId)
    if (!current() || !source) return false
    if (source.bot || source.ws.kind !== 'worktree' || source.ws.hostId !== 'local') {
      return (await orca.host.call('workspace.open', { workspaceId })).opened
    }
    const cli = (await readSettings(orca)).orcaCli || resolveCli()
    const terminalId = (await resolveTerminal(source, cli, deps.terminalCli ?? runCli, current))?.handle
    if (!current() || !terminalId) return false
    return (await orca.host.call('terminal.focus', { terminalId })).focused
  }

  /** Share one lookup and creation across double clicks, including status bar shortcuts. */
  function openRow(item: FocusItem): Promise<boolean> {
    navigation = item.id
    const pending = opening.get(item.id)
    if (pending) return pending
    const task = navigate(item).finally(() => opening.delete(item.id))
    opening.set(item.id, task)
    return task
  }

  async function navigate(item: FocusItem): Promise<boolean> {
    const current = () => !disposed && navigation === item.id
    // A cached panel can be clickable before the worker finishes its first paired read.
    if (!remoteRead && item.env !== LOCAL_ENV && !selectorOf(item.env, item.id).startsWith('folder:')) await readRemote()
    const target = destination(item)
    if (!current() || target === null) return false
    if (typeof target === 'string') {
      const opened = item.env === LOCAL_ENV && target.startsWith('identity:')
        ? await openLocal(target, current)
        : (await orca.host.call('workspace.open', { workspaceId: target })).opened
      if (!current() || !opened) return false
    } else {
      const settings = await readSettings(orca)
      if (!settings.pairedEnvironments || !current()) return false
      const opened = await deps.remote?.open?.(target, settings.orcaCli, current).catch((error) => {
        if (current()) throw error
        return false
      })
      if (!current() || !opened) return false
      if (!target.ws.status?.terminalCount) checkedAt.delete(item.env)
    }
    if (item.env !== LOCAL_ENV && current()) {
      focused = item.id
      recheck(item.env)
    }
    if (item.completion !== undefined && current()) pendingOpened.set(item.id, item.completion)
    soon()
    return true
  }

  async function go(item: FocusItem): Promise<string> {
    return (await openRow(item)) ? item.title : 'not available here'
  }
  const goCommands = Array.from({ length: JUMP_BUTTONS }, (_, n) =>
    orca.commands.register(`focus.go${n + 1}`, async () => {
      const item = targets[n]
      return item ? go(item) : 'nothing to go to'
    })
  )

  /** One refresh at a time; a request during one runs once more after it. */
  function refresh(): Promise<FocusSnapshot> {
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      try {
        let result: FocusSnapshot
        do {
          again = false
          result = await refreshOnce()
        } while (again)
        return result
      } finally {
        running = null
      }
    })()
    return running
  }

  function soon(): void {
    if (timer || disposed) return
    timer = setTimeout(() => {
      timer = null
      void refresh().catch((error) => orca.log(`focus refresh failed: ${String(error)}`))
    }, DEBOUNCE_MS)
  }

  function remoteSoon(): void {
    void readRemote().then(soon, (error) => orca.log(`focus: paired read failed: ${String(error)}`))
  }

  orca.panels.handle('focus.list', async (input) => {
    await load()
    if (!input?.refresh && input?.expanded && snapshot) {
      for (const section of snapshot.environments) {
        if (section.here || section.error) continue
        if (input.expanded[section.id] ?? (section.pinned.length + section.active.length > 0)) recheck(section.id)
      }
    }
    if (input?.refresh) {
      const paired = readRemote()
      // Repaint local changes during a manual refresh, without waiting for the slowest host.
      if (input.progressive && remoteRead) await refresh()
      await paired
    }
    if (input?.refresh || !snapshot) return refresh()
    return snapshot
  })
  orca.panels.handle('focus.refreshHost', async ({ id }) => {
    await refreshHost(id)
    return null
  })
  /**
   * Orca moved to another workspace. Arriving at a finished one, or leaving one that finished while
   * it was on screen, counts as having opened it.
   */
  async function onFocus(next: string | null): Promise<void> {
    await load()
    const previous = focused
    focused = next
    if (previous === undefined || previous === next) return
    for (const id of [previous, next]) {
      const row = id && completions.rows[id]
      if (id && row && !row.acknowledged) {
        // Leaving an already visible task clears its mark without adding a follow-up row.
        const requests = id === next ? pendingOpened : pendingSeen
        requests.set(id, row.token)
      }
    }
  }

  orca.panels.handle('focus.open', async ({ id }) => {
    await load()
    const item = (snapshot && allItems(snapshot).find((row) => row.id === id)) ?? quietOverflow?.find((row) => row.id === id)
    if (!item) throw new Error('Workspace no longer listed. Refresh Focus and try again.')
    return { opened: await openRow(item) }
  })
  orca.panels.handle('focus.searchQuiet', async ({ query }) => {
    if (!quietOverflow) await refresh()
    const matches = (quietOverflow ?? []).filter((row) => matchesQuery(row, query))
    return { items: matches.slice(0, QUIET_ROW_CAP), hidden: Math.max(0, matches.length - QUIET_ROW_CAP) }
  })
  orca.panels.handle('focus.markSeen', async ({ items }) => {
    await load()
    const requested = new Map(items.map(({ id, token }) => [id, token]))
    const selected = snapshot ? allItems(snapshot).filter((item) =>
      item.status === 'done' && item.completion !== undefined && requested.get(item.id) === item.completion
    ) : []
    if (selected.some((item) => item.env !== LOCAL_ENV)) await readRemote()
    for (const item of selected) pendingSeen.set(item.id, item.completion!)
    return refresh()
  })
  orca.panels.handle('focus.pin', async ({ id, pinned }) => {
    await load()
    pins = pinned ? [...new Set([...pins, id])] : pins.filter((p) => p !== id)
    await orca.storage.set(PINS_KEY, pins)
    return refresh()
  })
  orca.panels.handle('focus.dismissSeen', async ({ id, seenAt }) => {
    await load()
    if (seen[id] === seenAt && !pins.includes(id)) pendingDismissals.set(id, seenAt)
    return refresh()
  })
  orca.panels.handle('focus.reviewClose', ({ id }) => closeReply(() => closer.review(id)))
  orca.panels.handle('focus.confirmClose', ({ token, action }) => closeReply(() => closer.confirm(token, action)))
  orca.panels.handle('focus.cancelClose', async ({ token }) => {
    closer.cancel(token)
    return null
  })
  orca.panels.handle('focus.executeClose', async ({ token }) => {
    try {
      return await closeReply(() => closer.execute(token))
    } finally {
      // Even an interrupted multi-pane close may have stopped a process.
      soon()
      remoteSoon()
    }
  })

  /** The status bar button and the `focus.show` command: bring the Focus panel back from anywhere. */
  const showCommand = orca.commands.register('focus.show', async () => {
    if (!deps.remote) return 'Focus panel is not available here'
    await deps.remote.showPanel((await readSettings(orca)).orcaCli)
    return 'Focus'
  })

  const subscriptions = [
    showCommand,
    ...goCommands,
    orca.events.on('agent.status.changed', soon),
    orca.events.on('workspace.changed', async ({ context }) => {
      try {
        await onFocus(context?.workspaceId ?? null)
      } catch (error) {
        orca.log(`focus: workspace change not handled: ${String(error)}`)
      }
      soon()
    }),
    orca.events.on('workspace.created', soon),
    orca.events.on('workspace.removed', soon),
    orca.settings.onDidChange(() => {
      closeTargets.clear()
      remoteSoon()
    })
  ]
  const heartbeat = setInterval(remoteSoon, HEARTBEAT_MS)
  soon()
  remoteSoon()

  return {
    dispose() {
      disposed = true
      closeTargets.clear()
      navigation = undefined
      clearInterval(heartbeat)
      if (timer) clearTimeout(timer)
      for (const s of subscriptions) s.dispose()
    }
  }
}
