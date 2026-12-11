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
  isBotWorkspace,
  liveStatus,
  LOCAL_ENV,
  localName,
  newlyDone,
  parseEnvLabels,
  watchedItems,
  withFinished,
  type AgentRow,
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
import { selectorOf, type RemoteRead, type RemoteSource } from './remote'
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
 * The only timer. This machine is refreshed by Orca's events (agent status, workspace changed, created,
 * removed), but closing a terminal sends none (checked on Orca 1.4.304: a terminal created and closed in a
 * workspace produced no event), and a paired server's events never reach a plugin. So once a minute the paired
 * servers are read through the CLI (one run each) and this machine is refreshed with them.
 */
const HEARTBEAT_MS = 60_000
const DEBOUNCE_MS = 300

type Stored = { seen: SeenMemory; done: string[]; busy?: string[]; finished?: FinishedMemory }

type Settings = {
  seenLingerMinutes: number
  environments: string
  pairedEnvironments: boolean
  notifyOnDone: boolean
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
    seenLingerMinutes: count(all.seenLingerMinutes, 0),
    environments: typeof all.environments === 'string' ? all.environments : '',
    pairedEnvironments: all.pairedEnvironments !== false,
    notifyOnDone: all.notifyOnDone === true,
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

/**
 * The tooltip of the status bar button: waiting rows, then finished ones not opened yet, then the
 * working ones, one `• environment · name · age` line each (a working row's age is the time since it
 * started), at most 12, then `• 외 N개`; `확인할 것 없음` when there is nothing. The bullet keeps the
 * entries apart if Orca shows the tooltip on one line.
 */
/** The rows that need a look, in the tooltip's order: waiting, finished and not opened, then working. */
export function attentionRows(snapshot: FocusSnapshot): FocusItem[] {
  const order = ['input', 'done', 'working']
  return watchedItems(snapshot)
    .filter((i) => order.includes(i.status))
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.since - a.since)
}

/** How many workspaces get a status bar button of their own. */
export const JUMP_BUTTONS = 3

/** A button's text: a mark for the status and a short title, e.g. `● server-task`. */
export function jumpText(item: FocusItem): string {
  const mark = item.status === 'input' ? '!' : item.status === 'done' ? '✓' : '●'
  const title = [...(item.name || item.title)]
  return `${mark} ${title.length > 14 ? `${title.slice(0, 13).join('')}…` : title.join('')}`
}

export function tooltipText(snapshot: FocusSnapshot, now: number): string {
  const names = new Map(snapshot.environments.map((s) => [s.id, s.name]))
  const rows = attentionRows(snapshot)
  const lines = rows.slice(0, TOOLTIP_ROWS).map((i) => {
    const where = i.bot ? '봇' : (names.get(i.env) ?? i.env)
    return `• ${where} · ${i.title}${i.jobs.length > 1 ? ` (${i.jobs.length}개)` : ''}${i.since > 0 ? ` · ${ago(i.since, now)}` : ''}`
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

export function activateFocus(orca: OrcaWorkerApi, deps: { remote?: RemoteSource; avatars?: AvatarSource } = {}): { dispose(): void } {
  let snapshot: FocusSnapshot | null = null
  /** Row id -> environment, for `focus.open`. */
  let envOf = new Map<string, string>()
  /** Ids of the rows that are bots, for `focus.open`. */
  let botIds = new Set<string>()
  let previousDone = new Set<string>()
  let previousBusy = new Set<string>()
  let seen: SeenMemory = {}
  let finished: FinishedMemory = {}
  let pins: string[] = []
  let loaded = false
  /** The workspace Orca shows now; undefined until Orca says. */
  let focused: string | null | undefined
  let remote: RemoteRead = NO_REMOTE
  let remoteRead = false
  let remoteRunning: Promise<void> | null = null
  let running: Promise<FocusSnapshot> | null = null
  let again = false
  let timer: ReturnType<typeof setTimeout> | null = null

  async function load(): Promise<void> {
    if (loaded) return
    loaded = true
    const stored = (await orca.storage.get(STATE_KEY)) as Stored | null
    if (stored) {
      seen = stored.seen ?? {}
      previousDone = new Set(stored.done ?? [])
      previousBusy = new Set(stored.busy ?? [])
      finished = stored.finished ?? {}
    }
    // The snapshot of the last run, so a restarted worker has something to show until its first read.
    const storedSnapshot = (await orca.storage.get(SNAPSHOT_KEY)) as FocusSnapshot | null
    if (storedSnapshot && Array.isArray(storedSnapshot.environments)) snapshot ??= storedSnapshot
    const storedPins = await orca.storage.get(PINS_KEY)
    if (Array.isArray(storedPins)) pins = storedPins.filter((p): p is string => typeof p === 'string')
  }

  /** One read of the paired environments at a time; a failed read keeps their names and says why. */
  function readRemote(): Promise<void> {
    remoteRunning ??= (async () => {
      try {
        const settings = await readSettings(orca)
        if (!deps.remote || !settings.pairedEnvironments) {
          remote = NO_REMOTE
          return
        }
        remote = await deps.remote.read(settings.orcaCli)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        orca.log(`focus: paired environments not read: ${message}`)
        remote = { envs: remote.envs.map((env) => ({ ...env, error: message })), sources: [] }
      } finally {
        remoteRead = true
        remoteRunning = null
      }
    })()
    return remoteRunning
  }

  async function localSources(): Promise<Source[]> {
    const [list, hidden] = await Promise.all([orca.host.call('workspace.list', { includeStatus: true }), hiddenProjects(orca)])
    // Rows of a paired server are read by `remote`; skip them here if Orca ever lists them too.
    const rows = (list.workspaces as WorkspaceRow[]).filter((ws) => !ws.hostId?.startsWith('runtime:') || !deps.remote)

    // Ask for agents only where something may be going on.
    const candidates = rows.filter(
      (ws) =>
        seen[ws.id] !== undefined ||
        ws.status?.unread ||
        ws.status?.state === 'working' ||
        ws.status?.state === 'permission' ||
        ws.status?.state === 'done'
    )
    const agents = new Map<string, AgentRow[] | null>()
    await Promise.all(candidates.map(async (ws) => agents.set(ws.id, await agentsOf(orca, ws.id))))

    return Promise.all(
      rows.map(async (ws) => {
        const bot = isBotWorkspace(ws)
        return {
          env: LOCAL_ENV,
          ws,
          agents: agents.get(ws.id) ?? [],
          agentsKnown: agents.get(ws.id) != null,
          bot,
          hidden: !!ws.projectId && hidden.has(ws.projectId),
          avatar: bot && deps.avatars ? await deps.avatars.of(ws.path) : null
        }
      })
    )
  }

  async function compute(): Promise<FocusSnapshot> {
    await load()
    // The first list waits for the paired environments, so their rows are not taken for gone.
    if (!remoteRead) await readRemote()
    const settings = await readSettings(orca)
    const now = Date.now()
    const mascots = parseMascots(settings.botMascots)
    // A bot on this machine names its own mascot (bot.json); the others get one from the name table.
    const sources = [...(await localSources()), ...remote.sources].map((s) =>
      s.bot && !s.avatar ? { ...s, avatar: mascotByName(mascots, s.ws.name) } : s
    )
    const envs: EnvMeta[] = [{ id: LOCAL_ENV, name: LOCAL_ENV, error: null }, ...remote.envs]

    const raw = new Map<string, LiveStatus | null>()
    for (const source of sources) raw.set(source.ws.id, liveStatus(source.ws, source.agents, source.agentsKnown))
    const unreadable = (id: string) => remote.envs.some((env) => env.error && id.startsWith(`${env.id} `))
    ;({ finished, busy: previousBusy } = advanceFinished(previousBusy, raw, finished, now, unreadable))
    // A workspace whose terminals are all closed (the agent was left with `exit` and the terminal
    // closed) has nothing left to look at: its finished mark goes.
    for (const source of sources) if (source.ws.status?.terminalCount === 0) finished = acknowledge(finished, source.ws.id)
    const live = withFinished(raw, finished)
    seen = advanceSeen(previousDone, live, seen, now, settings.seenLingerMinutes)

    const next = buildSnapshot({
      envs,
      sources,
      live,
      seen,
      finished,
      pins,
      focused: focused ?? null,
      options: { seenLingerMinutes: settings.seenLingerMinutes, labels: parseEnvLabels(settings.environments), localName: LOCAL_NAME },
      now
    })

    const justDone = newlyDone(previousDone, watchedItems(next))
    if (settings.notifyOnDone && justDone.length > 0) {
      await Promise.allSettled(
        justDone.slice(0, 3).map((item) =>
          orca.host.call('notifications.show', {
            title: `${item.name} finished`,
            body: [item.project, item.summary].filter(Boolean).join(' · ')
          })
        )
      )
    }
    const items = allItems(next)
    envOf = new Map(items.map((item) => [item.id, item.env]))
    botIds = new Set(items.filter((i) => i.bot).map((i) => i.id))
    previousDone = new Set(items.filter((i) => i.status === 'done').map((i) => i.id))
    await orca.storage.set(STATE_KEY, { seen, done: [...previousDone], busy: [...previousBusy], finished })
    return next
  }

  /** What the status bar shows now; it is redrawn only when this changes. */
  let lastBar = ''

  async function publish(next: FocusSnapshot): Promise<void> {
    const changed = JSON.stringify({ ...next, generatedAt: 0 }) !== JSON.stringify({ ...snapshot, generatedAt: 0 })
    snapshot = next
    if (!changed) return
    void Promise.resolve(orca.storage.set(SNAPSHOT_KEY, next)).catch(() => undefined)
    orca.panels.post('focus.changed', next)
    await updateJumpButtons(next)
    const bar = statusBarText(next.counts, tooltipText(next, Date.now()))
    const shown = JSON.stringify(bar)
    if (shown === lastBar) return
    lastBar = shown
    await orca.host.call('statusBar.update', { id: STATUS_BAR_ID, ...bar, visible: true }).catch(() => {
      lastBar = ''
    })
  }

  /** The workspaces the status bar buttons go to, most urgent first. */
  let targets: FocusItem[] = []
  let lastJumps = ''

  async function updateJumpButtons(next: FocusSnapshot): Promise<void> {
    targets = attentionRows(next).slice(0, JUMP_BUTTONS)
    const shown = JSON.stringify(targets.map((t) => [t.id, t.status, t.title]))
    if (shown === lastJumps) return
    lastJumps = shown
    await Promise.all(
      Array.from({ length: JUMP_BUTTONS }, (_, n) => {
        const t = targets[n]
        const id = `${STATUS_BAR_ID}-${n + 1}`
        return orca.host
          .call('statusBar.update', t ? { id, text: jumpText(t), tone: t.status === 'input' ? 'warning' : t.status === 'done' ? 'success' : 'accent', tooltip: `${t.title} — press to go there`, visible: true } : { id, visible: false })
          .catch(() => {
            lastJumps = ''
          })
      })
    )
  }

  /** Shows a workspace in Orca: here with `workspace.open`, on a paired server through the CLI. */
  async function go(item: FocusItem): Promise<string> {
    finished = acknowledge(finished, item.id)
    const opened = await openRemoteBot(item.env, item.id, item.name)
    if (opened) return opened
    const hint = folderHint(item.env, item.id)
    if (hint) return hint
    if (item.env === LOCAL_ENV) await orca.host.call('workspace.open', { workspaceId: item.id })
    else if (deps.remote) await deps.remote.open(item.env, selectorOf(item.env, item.id), (await readSettings(orca)).orcaCli)
    else return 'not available here'
    soon()
    return item.title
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
          result = await compute()
          await publish(result)
        } while (again)
        return result
      } finally {
        running = null
      }
    })()
    return running
  }

  function soon(): void {
    if (timer) clearTimeout(timer)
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
    if (input?.refresh) await readRemote()
    if (input?.refresh || !snapshot) return refresh()
    return snapshot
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
    for (const id of [previous, next]) if (id) finished = acknowledge(finished, id)
  }

  /** What to say when a row of a paired server cannot be shown in this window. */
  function folderHint(env: string, id: string): string | null {
    if (env === LOCAL_ENV || !selectorOf(env, id).startsWith('folder:')) return null
    const name = snapshot?.environments.find((s) => s.id === env)?.name ?? env
    return `이 항목은 ${name}의 Orca 사이드바에서 열어 주세요 (폴더 워크스페이스는 다른 기기에서 열 수 없습니다)`
  }

  /**
   * A bot of a paired server: its Home chat is opened and made the active tab in that server's own Orca
   * window (`orca bot chats open --focus`, which the CLI documents as the host's window). Returns the
   * sentence to show, or null when the row is not such a bot or has no Home chat.
   */
  async function openRemoteBot(env: string, id: string, name: string): Promise<string | null> {
    if (env === LOCAL_ENV || !botIds.has(id) || !deps.remote) return null
    const where = snapshot?.environments.find((s) => s.id === env)?.name ?? env
    try {
      if (!(await deps.remote.openBot(env, name, (await readSettings(orca)).orcaCli))) return null
    } catch (error) {
      orca.log(`focus: bot chat not opened: ${String(error)}`)
      return null
    }
    return `${where}의 Orca에서 ${name} Home 채팅을 열었습니다. 이 화면에 보이지 않으면 사이드바의 봇 폴더에서 열어 주세요`
  }

  orca.panels.handle('focus.open', async ({ id }) => {
    await load()
    finished = acknowledge(finished, id)
    const env = envOf.get(id) ?? LOCAL_ENV
    const item = snapshot ? allItems(snapshot).find((i) => i.id === id) : undefined
    const opened = item ? await openRemoteBot(env, id, item.name) : null
    if (opened) return { opened: true, hint: opened }
    const hint = folderHint(env, id)
    if (hint) return { opened: false, hint }
    if (env === LOCAL_ENV) await orca.host.call('workspace.open', { workspaceId: id })
    else if (deps.remote) await deps.remote.open(env, selectorOf(env, id), (await readSettings(orca)).orcaCli)
    else return { opened: false }
    soon()
    return { opened: true }
  })
  orca.panels.handle('focus.pin', async ({ id, pinned }) => {
    await load()
    pins = pinned ? [...new Set([...pins, id])] : pins.filter((p) => p !== id)
    await orca.storage.set(PINS_KEY, pins)
    return refresh()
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
    orca.settings.onDidChange(remoteSoon)
  ]
  const heartbeat = setInterval(remoteSoon, HEARTBEAT_MS)
  soon()
  remoteSoon()

  return {
    dispose() {
      clearInterval(heartbeat)
      if (timer) clearTimeout(timer)
      for (const s of subscriptions) s.dispose()
    }
  }
}
