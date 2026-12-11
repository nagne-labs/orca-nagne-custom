// Paired Orca environments (the "회사" or "맥북" Orca this one is paired with). The plugin API's
// `workspace.list` returns only this Orca's own workspaces (checked on Orca 1.4.304), so these are
// read through the Orca CLI, which reaches a paired server with `--environment`. Drop this file
// when `workspace.list` and `workspace.open` handle paired hosts everywhere. Only read from a
// paired CLI. Sending it an activation would change the other computer's window.
import { execFile } from 'node:child_process'
import { revealOnDesktop, type DesktopReveal } from './desktop'
import type { AgentRow, EnvMeta, Source, WorkspaceRow } from './model'

/** Keep the owner's raw id in the worker. The panel and stored pins use the stable CLI selector. */
export type PairedSource = Source & { worktreeId?: string }
export type RemoteRead = { envs: EnvMeta[]; sources: PairedSource[] }

export interface RemoteSource {
  /** Every paired environment with its workspaces; an unreachable one comes back with `error`. */
  read(cli?: string): Promise<RemoteRead>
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
  state?: string
  agentType?: string | null
  taskTitle?: string | null
  conversationName?: string | null
  displayName?: string | null
  stateStartedAt?: number
}

type PsRow = {
  workspaceKind?: string
  worktreeId?: string
  repoId?: string | null
  repo?: string | null
  path?: string
  branch?: string | null
  displayName?: string
  botHome?: boolean
  isArchived?: boolean
  unread?: boolean
  liveTerminalCount?: number
  lastActivityAt?: number | null
  status?: string
  agents?: PsAgent[]
  address?: { worktree?: string } | null
}

const STATES = new Set(['working', 'permission', 'done', 'active', 'inactive'])
const AGENT_STATES = new Set(['working', 'blocked', 'waiting', 'done'])

function agentsOf(row: PsRow): AgentRow[] {
  const agents: AgentRow[] = []
  for (const a of row.agents ?? []) {
    if (!a.state || !AGENT_STATES.has(a.state)) continue
    agents.push({
      terminalId: a.address ?? null,
      title: a.conversationName?.trim() || a.displayName?.trim() || null,
      agent: a.agentType ?? null,
      state: a.state as AgentRow['state'],
      stateStartedAt: a.stateStartedAt ?? 0,
      task: a.taskTitle?.trim() ? { title: a.taskTitle.trim() } : null
    })
  }
  return agents
}

/** Maps the `result` of `orca worktree ps --environment <id> --json` to the model's rows. */
export function sourcesFromPs(envId: string, result: unknown): PairedSource[] {
  const rows = (result as { worktrees?: PsRow[] } | null)?.worktrees
  if (!Array.isArray(rows)) return []
  const sources: PairedSource[] = []
  for (const row of rows) {
    const selector = row.address?.worktree ?? row.worktreeId
    if (!selector || row.isArchived) continue
    const bot = row.botHome === true
    const ws: WorkspaceRow = {
      id: remoteId(envId, selector),
      kind: row.workspaceKind === 'git' ? 'worktree' : 'folder',
      name: row.displayName?.trim() || row.repo?.trim() || selector,
      project: bot ? null : (row.repo ?? null),
      projectId: bot ? null : (row.repoId ?? row.repo ?? null),
      path: row.path ?? '',
      branch: row.branch?.replace(/^refs\/heads\//, '') || null,
      hostId: `runtime:${encodeURIComponent(envId)}`,
      status: {
        state: (row.status && STATES.has(row.status) ? row.status : 'inactive') as NonNullable<WorkspaceRow['status']>['state'],
        unread: row.unread === true,
        terminalCount: row.liveTerminalCount ?? 0,
        lastActivityAt: row.lastActivityAt || null
      }
    }
    sources.push({ env: envId, ws, worktreeId: row.worktreeId, agents: agentsOf(row), agentsKnown: Array.isArray(row.agents), bot })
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
const runCli: CliRun = (cli, args) =>
  new Promise((resolve, reject) => {
    execFile(cli, [...args, '--json'], { timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT, windowsHide: true }, (error, stdout) => {
      let receipt: { ok?: boolean; result?: unknown; error?: { message?: string } } | null = null
      try {
        receipt = JSON.parse(stdout)
      } catch {
        receipt = null
      }
      if (receipt?.ok) return resolve(receipt.result)
      reject(new Error(receipt?.error?.message || (error ? brief(error) : 'the Orca CLI printed no result')))
    })
  })

type Terminal = {
  worktreeId?: string
  handle?: string
  tabId?: string
  leafId?: string | null
  orphaned?: boolean
  connected?: boolean
}

export function createCliRemote(defaultCli: string = resolveCli(), run: CliRun = runCli, reveal: DesktopReveal = revealOnDesktop): RemoteSource {
  return {
    async read(override) {
      const cli = override?.trim() || defaultCli
      const listed = (await run(cli, ['environment', 'list'])) as { environments?: { id: string; name: string }[] }
      const paired = listed.environments ?? []
      const sources: PairedSource[] = []
      const envs = await Promise.all(
        paired.map(async (env): Promise<EnvMeta> => {
          try {
            const result = await run(cli, ['worktree', 'ps', '--environment', env.id, '--limit', '500'])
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
      const { env, ws, worktreeId, agents } = source
      if (!worktreeId || ws.hostId !== `runtime:${encodeURIComponent(env)}` || !current()) return false
      // Pane keys in worktree ps can outlive the tab. Resolve the current ids only on a click.
      const result = await run(override || defaultCli, [
        'terminal', 'list', '--environment', env, '--worktree', selectorOf(env, ws.id)
      ]) as { terminals?: Terminal[] }
      if (!current()) return false
      if (!Array.isArray(result?.terminals) || result.terminals.some((t) => t.worktreeId !== worktreeId)) {
        throw new Error('The workspace changed. Refresh Focus and try again.')
      }
      const panes = result.terminals.filter((t) => !t.orphaned && t.tabId && t.tabId.length <= 128)
      const agent = agents.find((a) => a.state === 'waiting' || a.state === 'blocked') ??
        agents.find((a) => a.state === 'working') ?? agents[0]
      const pane = (agent?.terminalId && panes.find((t) => t.handle === agent.terminalId)) ||
        panes.find((t) => t.connected) || panes[0]
      // A quiet workspace may have no tab. Orca 1.4 activates the workspace first and ignores
      // unknown tabs. Use a non-UUID with no leaf so Orca chooses the initial surface itself.
      return reveal({
        executionHostId: ws.hostId,
        worktreeId,
        tabId: pane?.tabId ?? 'focus:workspace-only',
        ...(pane?.leafId && pane.leafId.length <= 128 ? { leafId: pane.leafId } : {})
      })
    },
    async showPanel(override) {
      await run(override?.trim() || defaultCli, ['plugin', 'open', PANEL_PLUGIN, '--panel', 'focus'])
    }
  }
}
