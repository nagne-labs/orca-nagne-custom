// Pure rules for the Focus panel: which workspaces are live, which fold away, how they split into
// environment sections and the bot section. No host calls here, so every rule is unit-tested in
// model.test.ts.

/** One row of `workspace.list({ includeStatus: true })`. Paired environments are mapped to it too. */
export type WorkspaceRow = {
  id: string
  kind: 'worktree' | 'folder'
  name: string
  project?: string | null
  projectId?: string | null
  path: string
  branch: string | null
  hostId: string | null
  status?: {
    state: 'working' | 'permission' | 'done' | 'active' | 'inactive'
    unread: boolean
    terminalCount: number
    lastActivityAt: number | null
    /** Terminal output identifies a completion even if a later visit changes lastActivityAt. */
    lastOutputAt?: number
  }
}

/** One agent of `agents.list({ workspaceId })`. */
export type AgentRow = {
  terminalId: string | null
  title: string | null
  agent: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  stateStartedAt: number
  task?: { title: string } | null
  /** The agent's Orca session id. */
  sessionId?: string | null
  /** Orca runs this agent as a structured (headless) session: it owns no terminal. Read from `worktree ps`. */
  structuredHostOwned?: boolean
}

/** The environment a workspace was read from: this Orca, or a paired Orca server. */
export const LOCAL_ENV = 'local'

/** One workspace with everything the rules need, whichever environment it came from. */
export type Source = {
  /** `LOCAL_ENV` or a paired environment's id. */
  env: string
  ws: WorkspaceRow
  /** Raw worktree id from the same host's activity inventory. Worker only. */
  worktreeId?: string
  isMainWorktree?: boolean
  agents: readonly AgentRow[]
  /** The workspace is an Orca bot's home. */
  bot: boolean
  /** A linked project's owner. Only the home's own agents determine the bot's status. */
  botName?: string
  /** A restored terminal explicitly names another project. Do not reuse its cached title. */
  conflictingTitle?: boolean
  /** `agents` is Orca's answer for this workspace, not a failed or skipped read. */
  agentsKnown?: boolean
  /** Its project is hidden in Orca's own sidebar. */
  hidden?: boolean
  /** A bot's picture as a data URL, as Orca's sidebar shows it; null when unknown. */
  avatar?: string | null
}

export type EnvMeta = {
  id: string
  /** The name Orca knows it by, e.g. `orca-Work`. */
  name: string
  /** Why its workspaces could not be read, else null. */
  error: string | null
}

/** working: an agent runs. input: an agent waits for you. done: it stopped and you have not opened the workspace since. seen: opened, lingering. */
export type LiveStatus = 'working' | 'input' | 'done' | 'seen'
/** Idle is a status. Only old, unpinned idle workspaces belong in Quiet. */
export type FocusStatus = LiveStatus | 'idle'

export type Job = { agent: string | null; summary: string | null; state: 'working' | 'blocked' | 'waiting'; since: number }

export type FocusItem = {
  id: string
  env: string
  /** `project · workspace`, or just one of them when they say the same thing. */
  title: string
  name: string
  project: string
  status: FocusStatus
  botName?: string
  /** Display-only mirrors of live project rows. The project's own row owns counts and alerts. */
  linked?: { title: string; status: 'input' | 'working'; since: number }[]
  /** Short path disambiguating identically named checkouts in the same environment. */
  location?: string
  /** Identifies one completion. A later task in the same workspace gets a different value. */
  completion?: number
  /** Present on a retained row so a stale dismissal cannot affect a newer visit. */
  seenAt?: number
  /** A terminal can be closed or a linked checkout can be removed after review. */
  canClose?: boolean
  agent: string | null
  /** The agent's task or tab title, else null. */
  summary: string | null
  /** Every agent of the workspace that works or waits, most urgent first; two jobs in one workspace are two entries. */
  jobs: Job[]
  /** When the current status began, or the last activity of an idle row (ms). */
  since: number
  bot: boolean
  pinned: boolean
  /** A bot's picture as a data URL, else null. */
  avatar: string | null
}

export type EnvSection = {
  id: string
  name: string
  /** Orca's own name of a paired environment; an `Environment names` line may use it instead of the id. */
  orcaName?: string
  /** This Orca's own machine. */
  here: boolean
  error: string | null
  /** Rows you starred, whatever their status, most urgent first; always listed on top. */
  pinned: FocusItem[]
  /** Live work first, then recently active workspaces and rows with no known activity time. */
  active: FocusItem[]
  /** Idle for at least three days, newest first. */
  older: FocusItem[]
  /** Quiet rows past the row cap, only counted. */
  olderHidden: number
}

export type BotSection = {
  /** Bots you pulled out; always listed. */
  pinned: FocusItem[]
  /** Running and waiting bots surface even when the fold is closed. Optional on old snapshots. */
  active?: FocusItem[]
  /** Every other bot; listed inside the fold. */
  folded: FocusItem[]
}

export type FocusSnapshot = {
  loadingPaired?: boolean
  environments: EnvSection[]
  bots: BotSection
  /** Environment rows and visible bots. */
  counts: Record<LiveStatus, number>
  /** The workspace Orca shows now on this machine, for the highlight; null when none or unknown. */
  focused: string | null
  generatedAt: number
}

/** Workspace id -> when we noticed you opened it after it finished (ms). */
export type SeenMemory = Record<string, number>
export const KEEP_UNTIL_DISMISSED = -1

/** Workspace id -> when we noticed its agent stop (ms). Kept until you open the workspace. */
export type FinishedMemory = Record<string, number>

export type Completion = { id: string; token: number }
export type CompletionState = {
  sequence: number
  rows: Record<string, { token: number; activity: number | null; acknowledged: boolean }>
}

export type ViewOptions = {
  labels: readonly EnvLabel[]
  /** What this machine's section is called when no label names it; see `localName`. */
  localName?: string
}

export const QUIET_DAYS = 3
const QUIET_AFTER_MS = QUIET_DAYS * 86_400_000
export const QUIET_ROW_CAP = 30

/** Orca bots and other workspaces that belong to no project. */
export function isBotWorkspace(ws: Pick<WorkspaceRow, 'projectId' | 'path'>): boolean {
  if (!ws.projectId) return true
  return /[\\/]\.orca[\\/]bots[\\/]/.test(ws.path)
}

const isLiveAgent = (a: AgentRow): boolean => a.state === 'working' || a.state === 'blocked' || a.state === 'waiting'

/** The workspace's own status, before seen-memory: null means "nothing going on". */
export function liveStatus(
  ws: WorkspaceRow,
  agents: readonly AgentRow[] = [],
  /** `agents` is Orca's real answer (an empty list means no agent), not a failed read. */
  agentsKnown = false,
  bot = isBotWorkspace(ws)
): Exclude<LiveStatus, 'seen'> | null {
  // Orca's own `working` / `permission` can outlive the agent: after its terminal is closed, or the
  // agent was left with `exit`, no event clears it. With no live terminal, or an answered agent list
  // without a live agent in it, the state is stale and the workspace is quiet (done if unread).
  // Structured bot chats and host-owned structured agents (headless workers) report activity
  // without owning a shell or PTY. Without a terminal, only those host-owned agents count, and the
  // workspace's own state is still not trusted.
  const noTerminal = !bot && ws.status?.terminalCount === 0
  const liveAgent = agents.some(isLiveAgent)
  const stale = noTerminal || (agentsKnown && !liveAgent)
  const state = stale && (ws.status?.state === 'working' || ws.status?.state === 'permission') ? undefined : ws.status?.state
  const rows = noTerminal ? agents.filter((a) => a.structuredHostOwned === true && isLiveAgent(a)) : agents
  if (state === 'permission' || rows.some((a) => a.state === 'blocked' || a.state === 'waiting')) {
    return 'input'
  }
  if (state === 'working' || rows.some((a) => a.state === 'working')) return 'working'
  if (ws.status?.unread) return 'done'
  return null
}

const isBusy = (status: LiveStatus | null | undefined): boolean => status === 'working' || status === 'input'

/**
 * Moves finished-memory forward one refresh. Orca's own unread flag does not reliably turn on
 * when an agent stops (checked on Orca 1.4.304), so the stop is noticed here: a workspace that was
 * busy last time and is not busy now is remembered as finished. The mark goes when its agent
 * starts again, when the workspace is gone, or when `acknowledge` says you opened it. Rows that
 * could not be read this time (`unreadable`, e.g. their environment did not answer) keep their state.
 */
export function advanceFinished(
  previousBusy: ReadonlySet<string>,
  live: ReadonlyMap<string, LiveStatus | null>,
  memory: FinishedMemory,
  now: number,
  unreadable: (id: string) => boolean = () => false
): { finished: FinishedMemory; busy: Set<string> } {
  const finished: FinishedMemory = {}
  const busy = new Set<string>()
  for (const [id, at] of Object.entries(memory)) {
    if (unreadable(id) || (live.has(id) && !isBusy(live.get(id)))) finished[id] = at
  }
  for (const id of previousBusy) {
    if (unreadable(id)) busy.add(id)
    else if (live.has(id) && !isBusy(live.get(id))) finished[id] = now
  }
  for (const [id, status] of live) if (isBusy(status)) busy.add(id)
  return { finished, busy }
}

/** Finished-memory without a workspace you just opened. */
export function acknowledge(memory: FinishedMemory, id: string): FinishedMemory {
  const { [id]: _opened, ...rest } = memory
  return rest
}

/** Each workspace's status with finished-memory applied: a remembered stop reads as `done`. */
export function withFinished(live: ReadonlyMap<string, LiveStatus | null>, finished: FinishedMemory): Map<string, LiveStatus | null> {
  const next = new Map<string, LiveStatus | null>()
  for (const [id, status] of live) next.set(id, status ?? (finished[id] !== undefined ? 'done' : null))
  return next
}

/**
 * Acknowledging a row changes only Focus. Orca can keep reporting the same unread flag,
 * so remember which completion we saw until it clears, activity changes or work resumes.
 * Compare requested tokens after reading the latest status, never by workspace id alone.
 */
export function reconcileCompletions(
  sources: readonly Source[],
  raw: ReadonlyMap<string, LiveStatus | null>,
  finished: FinishedMemory,
  previous: CompletionState,
  requests: ReadonlyMap<string, number>,
  unreadable: (id: string) => boolean
) {
  const live = withFinished(raw, finished)
  const remaining = { ...finished }
  const rows: CompletionState['rows'] = {}
  let sequence = previous.sequence
  for (const [id, row] of Object.entries(previous.rows)) if (unreadable(id)) rows[id] = row
  for (const { ws, agents } of sources) {
    const id = ws.id
    if (live.get(id) !== 'done') continue
    const old = previous.rows[id]
    const activity = raw.get(id) === 'done'
      ? ws.status?.lastOutputAt ?? ws.status?.lastActivityAt ?? summaryOf(agents).since
      : null
    // Opening a workspace can itself clear unread before we reconcile a remembered stop.
    const same = old && (activity === old.activity || (activity === null && finished[id] !== undefined))
    const token = same ? old.token : ++sequence
    const acknowledged = (same && old.acknowledged) || requests.get(id) === token
    if (acknowledged) {
      live.set(id, null)
      delete remaining[id]
      if (raw.get(id) !== 'done') continue
    }
    rows[id] = { token, activity, acknowledged }
  }
  return { live, remaining, completions: { sequence, rows } }
}

/**
 * Keep opened completions until dismissal or the configured timeout. A temporary disconnect
 * preserves them, while a removed workspace or a new task ends the previous visit.
 */
export function advanceSeen(
  candidates: ReadonlySet<string>,
  live: ReadonlyMap<string, LiveStatus | null>,
  memory: SeenMemory,
  now: number,
  lingerMinutes: number,
  unreadable: (id: string) => boolean = () => false
): SeenMemory {
  const lingerMs = lingerMinutes === KEEP_UNTIL_DISMISSED ? Infinity : Math.max(0, lingerMinutes) * 60_000
  const next: SeenMemory = {}
  if (lingerMs === 0) return next
  for (const [id, at] of Object.entries(memory)) {
    if (live.get(id) !== null && !unreadable(id)) continue
    if (now - at < lingerMs) next[id] = at
  }
  for (const id of candidates) {
    if (live.has(id) && live.get(id) === null && next[id] === undefined) next[id] = now
  }
  return next
}

/** Letters and digits only, lower case: `👑 Bob-bot` and `bob bot` compare equal. */
export function plainName(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

/** Whether a line under a row only says the row's own name again (an emoji or punctuation apart). */
export function repeatsName(line: string | null | undefined, ...names: (string | null | undefined)[]): boolean {
  const text = plainName(line ?? '')
  if (!text) return false
  return names.some((name) => {
    const other = plainName(name ?? '')
    return other !== '' && (text === other || text.includes(other) || other.includes(text))
  })
}

/** The agents of a workspace that work or wait, most urgent first. */
export function jobsOf(agents: readonly AgentRow[]): Job[] {
  return agents
    .filter((a): a is AgentRow & { state: Job['state'] } => a.state === 'working' || a.state === 'blocked' || a.state === 'waiting')
    .sort((a, b) => rank(a.state) - rank(b.state) || b.stateStartedAt - a.stateStartedAt)
    .map((a) => ({ agent: a.agent, summary: a.task?.title?.trim() || a.title?.trim() || null, state: a.state, since: a.stateStartedAt }))
}

/** A short line for the row: the agent's task, else its tab title. */
export function summaryOf(agents: readonly AgentRow[]): { agent: string | null; summary: string | null; since: number | null } {
  const ordered = [...agents].sort((a, b) => rank(a.state) - rank(b.state) || b.stateStartedAt - a.stateStartedAt)
  const first = ordered[0]
  if (!first) return { agent: null, summary: null, since: null }
  const summary = first.task?.title?.trim() || first.title?.trim() || null
  return { agent: first.agent, summary, since: first.stateStartedAt }
}

function rank(state: AgentRow['state']): number {
  return state === 'blocked' || state === 'waiting' ? 0 : state === 'working' ? 1 : 2
}

/** `orca-Work = 🏢 회사` per line: the left side is an environment's id or name, `local` is this machine. */
export type EnvLabel = { key: string; label: string }

export function parseEnvLabels(text: string): EnvLabel[] {
  const labels: EnvLabel[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim().toLowerCase()
    const label = line.slice(eq + 1).trim()
    if (key && label) labels.push({ key, label })
  }
  return labels
}

/**
 * Writes one environment's name into the `Environment names` text: every line keyed by one of
 * `keys` (its id, or Orca's name for it) is replaced by a single `key = label` line in the place of
 * the first one, other lines and comments stay, and an empty label just removes them.
 */
export function setEnvLabel(text: string, keys: readonly string[], label: string): string {
  const wanted = new Set(keys.map((k) => k.toLowerCase()))
  const lines = text === '' ? [] : text.split(/\r?\n/)
  const out: string[] = []
  let at = -1
  for (const raw of lines) {
    const line = raw.trim()
    const eq = line.indexOf('=')
    const key = !line.startsWith('#') && eq > 0 ? line.slice(0, eq).trim().toLowerCase() : null
    if (key !== null && wanted.has(key)) {
      if (at === -1) at = out.length
      continue
    }
    out.push(raw)
  }
  const name = label.trim()
  if (name) out.splice(at === -1 ? out.length : at, 0, `${keys[0]} = ${name}`)
  return out.join('\n')
}

function labelIndex(env: Pick<EnvMeta, 'id' | 'name'>, labels: readonly EnvLabel[]): number {
  return labels.findIndex((l) => l.key === env.id.toLowerCase() || l.key === env.name.toLowerCase())
}

/** The default name of this machine's section: `This Mac`, `This PC` or `This computer`, with the computer name when known. */
export function localName(platform: string, host?: string): string {
  const base = platform === 'darwin' ? 'This Mac' : platform === 'win32' ? 'This PC' : 'This computer'
  const name = host?.trim()
  return name ? `${base} (${name})` : base
}

export function envName(env: Pick<EnvMeta, 'id' | 'name'>, labels: readonly EnvLabel[], local = 'This computer'): string {
  const i = labelIndex(env, labels)
  if (i !== -1) return labels[i]!.label
  return env.id === LOCAL_ENV ? local : env.name
}

/** `project · workspace`; one of them alone when the workspace is just the project's main checkout. */
export function titleOf(project: string, name: string): string {
  const p = project.trim()
  const n = name.trim()
  if (!p || p.toLowerCase() === n.toLowerCase()) return n
  if (!n) return p
  return `${p} · ${n}`
}

export function projectNameOf(ws: WorkspaceRow): string {
  return ws.project?.trim() || ''
}

function toItem(source: Source, status: FocusStatus, pinned: boolean, now: number, finishedAt?: number): FocusItem {
  const { ws } = source
  const lastActivity = ws.status?.lastActivityAt ?? 0
  const project = source.bot ? '' : projectNameOf(ws)
  const live = status === 'working' || status === 'input'
  const info = summaryOf(live ? source.agents.filter((a) => a.state !== 'done') : source.agents)
  return {
    id: ws.id,
    env: source.env,
    title: titleOf(project, ws.name),
    name: ws.name,
    project,
    ...(source.botName && !source.bot ? { botName: source.botName } : {}),
    status,
    agent: info.agent,
    summary: info.summary,
    jobs: live ? jobsOf(source.agents) : [],
    since: live ? (info.since ?? (lastActivity || now)) : (status === 'done' && finishedAt) || lastActivity || (status === 'idle' ? 0 : now),
    bot: source.bot,
    pinned,
    avatar: source.avatar ?? null
  }
}

// Reading a completion should keep it in the same group, even with many running jobs.
const STATUS_ORDER: Record<FocusStatus, number> = { input: 0, done: 1, seen: 1, working: 2, idle: 3 }

function byUrgency(a: FocusItem, b: FocusItem): number {
  return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.since - a.since || a.title.localeCompare(b.title)
}

/** Apply the same age boundary to incoming data and cached rows from earlier versions.
 * A missing timestamp is not proof of three days of inactivity. */
export function groupByAge(section: EnvSection, now: number, overflow?: FocusItem[]): EnvSection {
  const active: FocusItem[] = []
  const older: FocusItem[] = []
  for (const item of [...section.active, ...section.older]) {
    const quiet = item.status === 'idle' && item.since > 0 && now - item.since >= QUIET_AFTER_MS
    if (quiet) older.push(item)
    else active.push(item)
  }
  active.sort(byUrgency)
  older.sort(byUrgency)
  const extra = older.splice(QUIET_ROW_CAP)
  overflow?.push(...extra)
  return { ...section, active, older, olderHidden: section.olderHidden + extra.length }
}

/** Use the shortest distinct directory suffix. Names alone can match several checkouts. */
function locations(sources: readonly Source[]): Map<string, string> {
  const groups = new Map<string, WorkspaceRow[]>()
  for (const { bot, env, ws } of sources) {
    if (bot || !ws.path) continue
    const key = JSON.stringify([env, titleOf(projectNameOf(ws), ws.name).toLowerCase()])
    const group = groups.get(key) ?? []
    group.push(ws)
    groups.set(key, group)
  }
  const names = new Map<string, string>()
  for (const rows of groups.values()) {
    if (rows.length < 2) continue
    const paths = rows.map((row) => row.path.split(/[\\/]+/).filter(Boolean).join('/'))
    const unique = new Set(paths)
    if (unique.size < 2) continue
    const suffixes = new Map<string, number>()
    for (const path of unique) {
      const parts = path.split('/')
      for (let i = 0; i < parts.length; i++) {
        const suffix = parts.slice(i).join('/')
        suffixes.set(suffix, (suffixes.get(suffix) ?? 0) + 1)
      }
    }
    paths.forEach((path, i) => {
      const parts = path.split('/')
      let depth = 1
      while (depth < parts.length && suffixes.get(parts.slice(-depth).join('/')) !== 1) depth++
      names.set(rows[i]!.id, parts.slice(-depth).join('/'))
    })
  }
  return names
}

/**
 * Builds what the panel draws. Environments come in label order (this machine first among the
 * unlabeled). In each one, live rows are listed and quiet rows fold away; quiet rows of hidden
 * projects are dropped. Pinned and active bots are listed outside the quiet bot fold.
 */
export function buildSnapshot(input: {
  envs: readonly EnvMeta[]
  sources: readonly Source[]
  live: ReadonlyMap<string, LiveStatus | null>
  seen: SeenMemory
  finished?: FinishedMemory
  previous?: FocusSnapshot | null
  pins: readonly string[]
  focused?: string | null
  options: ViewOptions
  now: number
  /** The worker keeps these for search without growing panel events or persisted snapshots. */
  quietOverflow?: FocusItem[]
}): FocusSnapshot {
  const { envs, sources, live, seen, options, now } = input
  const finished = input.finished ?? {}
  const pins = new Set(input.pins)
  const previous = new Map(input.previous ? allItems(input.previous).map((item) => [item.id, item]) : [])

  const sections = new Map<string, EnvSection>()
  for (const env of envs) {
    sections.set(env.id, {
      id: env.id,
      name: envName(env, options.labels, options.localName),
      ...(env.id === LOCAL_ENV ? {} : { orcaName: env.name }),
      here: env.id === LOCAL_ENV,
      error: env.error,
      pinned: [],
      active: [],
      older: [],
      olderHidden: 0
    })
  }
  const bots = { pinned: [] as FocusItem[], active: [] as FocusItem[], folded: [] as FocusItem[] }
  const homes: FocusItem[] = []
  const owners = new Map<string, FocusItem | null>()
  const ownerKey = (env: string, name: string) => JSON.stringify([env, name.trim().normalize('NFC')])
  const paths = locations(sources)

  for (const source of sources) {
    const id = source.ws.id
    const status: FocusStatus = live.get(id) ?? (seen[id] !== undefined ? 'seen' : 'idle')
    const pinned = pins.has(id)
    if (!source.bot && !pinned && status === 'idle' && source.hidden) continue
    const item = toItem(source, status, pinned, now, finished[id])
    const location = paths.get(id)
    if (location) item.location = location
    if (status === 'seen') {
      item.seenAt = seen[id]
      // Opening can change lastActivityAt and clear the task title. Keep the completion's
      // position and search text until this workspace has new work.
      const before = previous.get(id)
      if (before?.status === 'done' || before?.status === 'seen') {
        item.since = before.since
        if (!source.conflictingTitle) item.summary ??= before.summary
        item.agent ??= before.agent
      }
    }
    if (source.bot) {
      homes.push(item)
      const key = ownerKey(source.env, source.botName || item.name)
      // Orca supplies a display name for the link. Ambiguous names must not identify a bot.
      owners.set(key, owners.has(key) ? null : item)
      continue
    }
    const section = sections.get(source.env)
    if (!section) continue
    if (pinned) section.pinned.push(item)
    else section.active.push(item)
  }
  for (const section of sections.values()) {
    for (const item of [...section.pinned, ...section.active]) {
      if (!item.botName || (item.status !== 'working' && item.status !== 'input')) continue
      const home = owners.get(ownerKey(item.env, item.botName))
      if (!home) continue
      const title = item.location ? `${item.title} · ${item.location}` : item.title
      ;(home.linked ??= []).push({ title, status: item.status, since: item.since })
    }
  }
  for (const item of homes) {
    item.linked?.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.since - a.since)
    if (item.pinned) bots.pinned.push(item)
    else if (item.linked || item.status === 'working' || item.status === 'input' ||
      item.status === 'seen' || finished[item.id] !== undefined) bots.active.push(item)
    else bots.folded.push(item)
  }
  bots.pinned.sort(byUrgency)
  bots.active.sort(byUrgency)
  bots.folded.sort(byUrgency)

  const order = (env: EnvMeta): number => {
    const i = labelIndex(env, options.labels)
    if (i !== -1) return i
    return options.labels.length + (env.id === LOCAL_ENV ? 0 : 1)
  }
  const environments = [...envs]
    .sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name))
    .map((env) => {
      const section = sections.get(env.id)!
      section.pinned.sort(byUrgency)
      return groupByAge(section, now, input.quietOverflow)
    })

  return {
    environments,
    bots,
    counts: countStatuses([...environments.flatMap((s) => [...s.pinned, ...s.active]), ...bots.pinned, ...bots.active]),
    focused: input.focused ?? null,
    generatedAt: now
  }
}

/** Match every word, including task titles outside the three lines shown on a row. */
export function matchesQuery(item: FocusItem, query: string): boolean {
  const normalize = (text: string) => text.normalize('NFC').toLowerCase()
  const text = normalize([item.title, item.project, item.name, item.location, item.botName, item.summary, item.agent,
    ...item.jobs.flatMap((job) => [job.summary, job.agent]), ...(item.linked ?? []).map((p) => p.title)].join(' '))
  return normalize(query).trim().split(/\s+/).every((word) => text.includes(word))
}

export function countStatuses(items: readonly FocusItem[]): Record<LiveStatus, number> {
  const counts: Record<LiveStatus, number> = { working: 0, input: 0, done: 0, seen: 0 }
  for (const item of items) if (item.status !== 'idle') counts[item.status] += 1
  return counts
}

/** Every row the snapshot lists, folded ones included. */
export function allItems(snapshot: FocusSnapshot): FocusItem[] {
  return [...snapshot.environments.flatMap((s) => [...s.pinned, ...s.active, ...s.older]), ...snapshot.bots.pinned, ...(snapshot.bots.active ?? []), ...snapshot.bots.folded]
}

/** Rows that count toward the status bar and notifications. */
export function watchedItems(snapshot: FocusSnapshot): FocusItem[] {
  return [...snapshot.environments.flatMap((s) => [...s.pinned, ...s.active]), ...snapshot.bots.pinned, ...(snapshot.bots.active ?? [])]
}

/** Rows that just became `done` (finished since the last refresh). */
export function newlyDone(previousDone: ReadonlySet<string>, items: readonly FocusItem[]): FocusItem[] {
  return items.filter((i) => i.status === 'done' && !previousDone.has(i.id))
}
