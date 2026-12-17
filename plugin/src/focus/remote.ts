// Paired Orca environments (the "회사" or "맥북" Orca this one is paired with). The plugin API's
// `workspace.list` returns only this Orca's own workspaces (checked on Orca 1.4.304), so these are
// read through the Orca CLI, which reaches a paired server with `--environment`. Drop this file
// when `workspace.list` and `workspace.open` handle paired hosts everywhere. Navigation always
// targets this desktop. Explicit terminal stops are handled separately in close.ts.
import { execFile } from 'node:child_process'
import {
  inventory, readLocalTerminals, readPairedActivity, revealChatOnHost, revealOnDesktop, showOnDesktop,
  type ChatReveal, type DesktopReveal
} from './desktop'
import { LOCAL_ENV, type AgentRow, type EnvMeta, type Source, type WorkspaceRow } from './model'

/** Keep the owner's raw id in the worker. The panel and stored pins use the stable CLI selector. */
export type PairedSource = Source
export type RemoteRead = { envs: EnvMeta[]; sources: PairedSource[] }

export interface RemoteSource {
  /** Every paired environment with its workspaces; an unreachable one comes back with `error`. */
  read(cli?: string): Promise<RemoteRead>
  /** Read activity only for a host already discovered by the full inventory. */
  readActivity?(envId: string, cli: string): Promise<unknown>
  /** Look up the current pane, then reveal it on this desktop if the click is still current. */
  open?(source: PairedSource, cli: string, current: () => boolean): Promise<boolean>
  /** Shows this plugin's Focus panel in Orca's right sidebar; opening it twice leaves it open. */
  showPanel(cli?: string): Promise<void>
}

/** The key Orca gives a plugin installed from a folder: publisher `local` + the manifest name. */
export const PANEL_PLUGIN = 'local.nagne-custom'

/** Row ids must be unique across environments, and say how to select the row there. */
export function remoteId(envId: string, selector: string): string {
  return `${envId} ${selector}`
}

export function selectorOf(envId: string, id: string): string {
  return id.slice(envId.length + 1)
}

type PsAgent = {
  address?: string | null
  paneKey?: string
  updatedAt?: number
  mainAgent?: { state?: string; stateStartedAt?: number }
  programStatus?: { state?: string; observedAt?: number }
  hasLivePty?: boolean
  state?: string
  agentType?: string | null
  taskTitle?: string | null
  conversationName?: string | null
  displayName?: string | null
  stateStartedAt?: number
  orcaSessionId?: string
  structuredHostOwned?: boolean
}

type PsRow = {
  workspaceKind?: string
  isMainWorktree?: boolean
  identity?: { key?: string }
  worktreeId?: string
  repoId?: string | null
  repo?: string | null
  path?: string
  branch?: string | null
  displayName?: string
  botHome?: boolean
  bot?: string
  isArchived?: boolean
  unread?: boolean
  liveTerminalCount?: number
  lastActivityAt?: number | null
  lastOutputAt?: number | null
  status?: string
  sidebarStatus?: string
  agents?: PsAgent[]
  address?: { worktree?: string } | null
}

const STATES = new Set(['working', 'permission', 'done', 'active', 'inactive'])
const AGENT_STATES = new Set(['working', 'blocked', 'waiting', 'done'])

function spinningCodex(pane: Terminal, after: number): boolean {
  const output = pane.lastOutputAt ?? 0
  return pane.connected === true && pane.agentIdentity === 'codex' && output > after &&
    Math.abs(Date.now() - output) < 30_000 && /^[\u2801-\u28ff◐-◓]\s/u.test(pane.title ?? '')
}

function agentsOf(row: PsRow, panes: Map<string, Terminal>): AgentRow[] {
  const agents: AgentRow[] = []
  for (const a of row.agents ?? []) {
    if (!a.state || !AGENT_STATES.has(a.state)) continue
    let state = a.state as AgentRow['state']
    let since = a.stateStartedAt ?? 0
    const pane = (a.address && panes.get(a.address)) || (a.paneKey && panes.get(a.paneKey))
    const own = pane && row.worktreeId && pane.worktreeId === row.worktreeId ? pane : null
    // A completed hook can outlive the turn. Only newer activity from the same
    // live agent may override it. Shell output and a project marked in-progress are insufficient.
    if (state === 'done' && a.hasLivePty !== false && (row.liveTerminalCount ?? 0) > 0) {
      const ended = Math.max(since, a.updatedAt ?? 0, a.mainAgent?.stateStartedAt ?? 0)
      const reported = a.programStatus?.observedAt ?? 0
      const signal = a.programStatus?.state
      if (reported > ended && (signal === 'working' || signal === 'blocked')) {
        state = signal
        since = reported
      } else if (own && a.agentType === 'codex' && spinningCodex(own, Math.max(ended, reported))) {
        state = 'working'
        since = own.lastOutputAt!
      }
    }
    agents.push({
      terminalId: own?.handle ?? a.address ?? null,
      title: a.conversationName?.trim() || a.displayName?.trim() || null,
      agent: a.agentType ?? null,
      state,
      stateStartedAt: since,
      task: a.taskTitle?.trim() ? { title: a.taskTitle.trim() } : null,
      // A headless worker owns no PTY. Keep Orca's flag so a terminal-less row is not read as stale,
      // and its session so a click can select its chat tab.
      ...(a.structuredHostOwned === true ? { structuredHostOwned: true } : {}),
      ...(a.orcaSessionId ? { sessionId: a.orcaSessionId } : {})
    })
  }
  // A newly started turn may have a terminal but no agent record yet. Use no
  // conversation title from this fallback, even if an older tab was restored.
  if (!row.agents?.length && row.worktreeId && (row.liveTerminalCount ?? 0) > 0) {
    for (const [handle, pane] of panes) {
      if (handle !== pane.handle || pane.worktreeId !== row.worktreeId || !spinningCodex(pane, 0)) continue
      agents.push({ terminalId: handle, agent: 'codex', state: 'working', stateStartedAt: pane.lastOutputAt!, title: null })
    }
  }
  return agents
}

function activityOf(row: PsRow, names: Set<string>, panes: Map<string, Terminal>) {
  const agents = agentsOf(row, panes)
  let conflictingTitle = false
  for (const agent of agents) {
    if (!agent.terminalId || !row.repo || row.botHome) continue
    const pane = panes.get(agent.terminalId)
    if (!pane || !row.worktreeId || pane.worktreeId !== row.worktreeId) continue
    // A restored tab can still name a different project. Never move its state to that
    // project, or let a previously cached conversation title reappear on a retained row.
    const parts = pane.title?.split(' | ')
    const label = parts && parts.length > 1 ? parts.at(-1)?.trim() : null
    if (label && label !== row.repo && names.has(label)) {
      if (agent.task?.title === agent.title || agent.task?.title === pane.title) agent.task = null
      agent.title = null
      conflictingTitle = true
    }
  }
  const terminalCount = row.liveTerminalCount ?? 0
  const state = row.status && STATES.has(row.status) ? row.status : 'inactive'
  // A live workspace can have no agent handle yet. Require the independent sidebar signal
  // before trusting such a status, so a closed CLI session cannot leave a ghost spinner.
  const busy = state === 'working' || state === 'permission'
  const confirmed = busy && row.sidebarStatus === state && (terminalCount > 0 || row.botHome)
  const agentsKnown = Array.isArray(row.agents) && !(confirmed && !agents.some((a) => a.state !== 'done'))
  return {
    agents, agentsKnown, conflictingTitle,
    isMainWorktree: row.isMainWorktree,
    botName: row.bot?.trim() || undefined,
    status: {
      state: state as NonNullable<WorkspaceRow['status']>['state'],
      unread: row.unread === true, terminalCount,
      lastActivityAt: Math.max(row.lastActivityAt ?? 0, row.lastOutputAt ?? 0) || null,
      ...(row.lastOutputAt && row.lastOutputAt > 0 ? { lastOutputAt: row.lastOutputAt } : {})
    }
  }
}

function activityRows(result: unknown) {
  const { worktrees, terminals } = (result ?? {}) as { worktrees?: PsRow[]; terminals?: Terminal[] }
  if (!Array.isArray(worktrees)) return []
  const rows = worktrees.filter((row) => !row.isArchived)
  const names = new Set(rows.map((row) => row.repo ?? ''))
  const panes = new Map<string, Terminal>()
  if (Array.isArray(terminals)) {
    for (const pane of terminals) {
      if (!pane.handle || pane.orphaned) continue
      panes.set(pane.handle, pane)
      if (pane.tabId && pane.leafId) panes.set(`${pane.tabId}:${pane.leafId}`, pane)
    }
  }
  return rows.map((row) => ({ row, activity: activityOf(row, names, panes) }))
}

/** Join an activity batch by the same exact id Orca uses for a workspace. */
export function localActivityFromPs(result: unknown) {
  const byId = new Map<string, ReturnType<typeof activityOf> & { worktreeId: string }>()
  for (const { row, activity } of activityRows(result)) {
    if (!row.worktreeId || !row.status || !STATES.has(row.status) || !Array.isArray(row.agents) ||
      typeof row.liveTerminalCount !== 'number' || typeof row.unread !== 'boolean') continue
    const id = row.identity?.key && !row.worktreeId.startsWith('folder:') ? `identity:${row.identity.key}` : row.worktreeId
    byId.set(id, { ...activity, worktreeId: row.worktreeId })
  }
  return byId
}

/** Maps the `result` of `orca worktree ps --environment <id> --json` to the model's rows. */
export function sourcesFromPs(envId: string, result: unknown): PairedSource[] {
  const sources: PairedSource[] = []
  for (const { row, activity } of activityRows(result)) {
    const selector = row.address?.worktree ?? row.worktreeId
    if (!selector) continue
    const bot = row.botHome === true
    const { status, ...details } = activity
    const ws: WorkspaceRow = {
      id: remoteId(envId, selector),
      kind: row.workspaceKind === 'git' ? 'worktree' : 'folder',
      name: row.displayName?.trim() || row.repo?.trim() || selector,
      project: bot ? null : (row.repo ?? null),
      projectId: bot ? null : (row.repoId ?? row.repo ?? null),
      path: row.path ?? '',
      branch: row.branch?.replace(/^refs\/heads\//, '') || null,
      hostId: `runtime:${encodeURIComponent(envId)}`,
      status
    }
    sources.push({ env: envId, ws, worktreeId: row.worktreeId, bot, ...details })
  }
  return sources
}

/**
 * The CLI that ships inside the Orca this worker runs in: `Contents/Resources/bin/orca` in the
 * macOS app, `resources\\bin\\orca.exe` next to `Orca.exe` on Windows (the worker's `PATH` need not
 * list it, and Node cannot start a `.cmd` without a shell). `orca` on PATH anywhere else.
 */
export function resolveCli(execPath: string = process.execPath, platform: string = process.platform): string {
  if (platform === 'darwin') {
    const at = execPath.indexOf('.app/Contents/')
    if (at !== -1) return `${execPath.slice(0, at)}.app/Contents/Resources/bin/orca`
  }
  if (platform === 'win32') {
    const at = Math.max(execPath.lastIndexOf('\\'), execPath.lastIndexOf('/'))
    if (at > 0 && /\.exe$/i.test(execPath)) return `${execPath.slice(0, at)}\\resources\\bin\\orca.exe`
  }
  return 'orca'
}

const TIMEOUT_MS = 10_000
const MAX_OUTPUT = 32 * 1024 * 1024

function brief(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  const text = (error instanceof Error ? error.message : String(error)) + (typeof code === 'string' ? ` (${code})` : '')
  const line = text.split('\n').find((l) => l.trim()) ?? 'failed'
  return line.length > 160 ? `${line.slice(0, 157)}...` : line
}

export type CliRun = (cli: string, args: string[]) => Promise<unknown>

/** Runs the Orca CLI with `--json` and no shell, asynchronously, with a timeout. */
export const runCli: CliRun = (cli, args) =>
  new Promise((resolve, reject) => {
    execFile(cli, [...args, '--json'], { timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT, windowsHide: true }, (error, stdout) => {
      let receipt: { ok?: boolean; result?: unknown; error?: { message?: string } } | null = null
      try {
        receipt = JSON.parse(stdout)
      } catch {
        receipt = null
      }
      if (receipt?.ok) return resolve(receipt.result)
      if ((error as { killed?: boolean } | null)?.killed && args[0] === 'worktree' && args[1] === 'rm') {
        return reject(new Error('Worktree removal timed out'))
      }
      reject(new Error(receipt?.error?.message || (error ? brief(error) : 'the Orca CLI printed no result')))
    })
  })

type Terminal = {
  ptyId?: string | null
  incarnationId?: string | null
  worktreeId?: string
  executionHostId?: string
  paneKey?: string
  handle?: string
  tabId?: string
  leafId?: string | null
  orphaned?: boolean
  connected?: boolean
  agentIdentity?: string
  lastOutputAt?: number
  title?: string
}

function preferredAgent(agents: readonly AgentRow[]) {
  return agents.find((a) => a.state === 'waiting' || a.state === 'blocked') ??
    agents.find((a) => a.state === 'working') ?? agents[0]
}

function preferredTerminal(agents: readonly AgentRow[]) {
  return preferredAgent(agents)?.terminalId
}

/** The session whose chat a click should show: the most urgent live agent, if it is a structured (headless) one. */
export function chatSession(agents: readonly AgentRow[]): string | undefined {
  const agent = preferredAgent(agents)
  return agent && agent.state !== 'done' && agent.structuredHostOwned === true && agent.sessionId ? agent.sessionId : undefined
}

/** Orca can retain a pane and handle after stopping its process. Missing fields are ambiguous. */
export function processless(t: Terminal): boolean {
  return t.ptyId === null && t.incarnationId === null && t.connected === true && t.orphaned === false &&
    t.executionHostId === 'local' && !!t.handle && /^term_[a-z0-9-]+$/i.test(t.handle) && !!t.tabId && !!t.leafId
}

/** A live PTY whose tab was closed: Orca keys it by its own PTY, and `terminal.reveal` reattaches it. */
export function detachedPty(t: { orphaned?: boolean; connected?: boolean; ptyId?: string | null; incarnationId?: string | null; tabId?: string; leafId?: string | null }): boolean {
  return t.orphaned === true && t.connected === true && !!t.ptyId && !!t.incarnationId &&
    t.tabId === `pty:${t.ptyId}` && t.leafId === t.tabId
}

/** Resolve live panes at click time. Never send input or a wake request to a sleeping agent. */
export async function resolveTerminal(source: Source, cli: string, run: CliRun, current: () => boolean) {
  const { env, ws, worktreeId } = source
  const local = env === LOCAL_ENV
  const selector = local ? ws.id : selectorOf(env, ws.id)
  if (ws.hostId !== (local ? 'local' : `runtime:${encodeURIComponent(env)}`) || !current()) return
  const scope = ['--environment', env, '--worktree', selector]
  const native = local && run === runCli ? readLocalTerminals(selector) : undefined
  const result = await (native ?? run(cli, ['terminal', 'list', ...scope])) as {
    terminals?: Terminal[]; totalCount?: number; truncated?: boolean
  }
  if (!current()) return
  if (!Array.isArray(result?.terminals) || result.terminals.some((t) =>
    !t.worktreeId || (worktreeId && t.worktreeId !== worktreeId) || t.executionHostId !== 'local')) {
    throw new Error('The workspace changed. Refresh Focus and try again.')
  }
  const panes = result.terminals.filter((t) => t.connected && !t.orphaned && t.ptyId && t.handle && t.tabId)
  const preferred = preferredTerminal(source.agents)
  if (panes.length) return panes.find((t) => t.handle === preferred) ?? panes[0]
  // Only detached PTYs left (their tabs were closed, e.g. after a desktop restart): reveal one to reattach it.
  const detached = result.terminals.filter((t) => detachedPty(t) && t.handle)
  if (detached.length) return detached.find((t) => t.handle === preferred) ?? detached[0]

  // Require a complete inventory with no processes, then verify the checkout before creating.
  if (source.bot || ws.kind !== 'worktree' || !ws.path || !selector.startsWith('identity:') ||
      result.truncated !== false || result.totalCount !== result.terminals.length ||
      !result.terminals.every(processless)) return
  const { worktree } = await run(cli, ['worktree', 'show', ...scope]) as { worktree?: {
    id?: string; identity?: { key?: string }; hostId?: string; path?: string; git?: { path?: string }; isArchived?: boolean
  } }
  if (!current() || !worktree?.id || (worktreeId && worktree.id !== worktreeId) || worktree.hostId !== 'local' ||
      !worktree.identity?.key || `identity:${worktree.identity.key}` !== selector ||
      worktree.path !== ws.path || worktree.git?.path !== ws.path || worktree.isArchived !== false) return
  const { terminal } = await run(cli, ['terminal', 'create', ...scope]) as { terminal?: Terminal }
  if (!current() || !terminal?.handle || !/^term_[a-z0-9-]+$/i.test(terminal.handle) ||
      terminal.executionHostId !== 'local' || terminal.worktreeId !== worktree.id || !terminal.ptyId ||
      result.terminals.some((t) => t.handle === terminal.handle || t.tabId === terminal.tabId)) return
  return terminal
}

export function createCliRemote(defaultCli: string = resolveCli(), run: CliRun = runCli, reveal: DesktopReveal = revealOnDesktop,
  chat: ChatReveal = revealChatOnHost): RemoteSource {
  const readHost = (cli: string, id: string) => inventory(
    run(cli, ['worktree', 'ps', '--environment', id, '--limit', '500']),
    run(cli, ['terminal', 'list', '--environment', id, '--limit', '500'])
  )
  return {
    async readActivity(envId, override) {
      if (!override && run === runCli) {
        const read = readPairedActivity(envId)
        if (read) return read
      }
      return readHost(override || defaultCli, envId)
    },
    async read(override) {
      const cli = override?.trim() || defaultCli
      const listed = (await run(cli, ['environment', 'list'])) as { environments?: { id: string; name: string }[] }
      const paired = listed.environments ?? []
      const sources: PairedSource[] = []
      const envs = await Promise.all(
        paired.map(async (env): Promise<EnvMeta> => {
          try {
            const result = await readHost(cli, env.id)
            sources.push(...sourcesFromPs(env.id, result))
            return { id: env.id, name: env.name, error: null }
          } catch (error) {
            return { id: env.id, name: env.name, error: brief(error) }
          }
        })
      )
      return { envs, sources }
    },
    async open(source, override, current) {
      const { env, ws, worktreeId } = source
      if (!worktreeId || ws.hostId !== `runtime:${encodeURIComponent(env)}` || !current()) return false
      // A headless worker's chat is a tab of its own, not a terminal. Show it when its host still has it.
      const session = chatSession(source.agents)
      if (session && await chat(env, session)) {
        if (!current()) return false
        return reveal({ executionHostId: ws.hostId, worktreeId, tabId: `agent-session:${session}` })
      }
      if (!current()) return false
      const pane = await resolveTerminal(source, override || defaultCli, run, current)
      if (!current() || !pane?.tabId || pane.tabId.length > 128) return false
      const leafId = pane.leafId ?? (pane.paneKey?.startsWith(`${pane.tabId}:`) ? pane.paneKey.slice(pane.tabId.length + 1) : null)
      return reveal({
        executionHostId: ws.hostId,
        worktreeId,
        tabId: pane.tabId,
        ...(leafId && leafId.length <= 128 ? { leafId } : {})
      })
    },
    async showPanel(override) {
      if (!override?.trim() && run === runCli) {
        try {
          await showOnDesktop(PANEL_PLUGIN)
          return
        } catch {
          // Older desktops still support the CLI route.
        }
      }
      await run(override?.trim() || defaultCli, ['plugin', 'open', PANEL_PLUGIN, '--panel', 'focus'])
    }
  }
}
