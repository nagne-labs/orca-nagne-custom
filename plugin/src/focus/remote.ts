// Paired Orca environments (the "회사" or "맥북" Orca this one is paired with). The plugin API's
// `workspace.list` returns only this Orca's own workspaces (checked on Orca 1.4.304), so these are
// read through the Orca CLI, which reaches a paired server with `--environment`. Drop this file
// when `workspace.list` starts returning `runtime:` hosts.
import { execFile } from 'node:child_process'
import type { AgentRow, EnvMeta, Source, WorkspaceRow } from './model'

export type RemoteRead = { envs: EnvMeta[]; sources: Source[] }

export interface RemoteSource {
  /** Every paired environment with its workspaces; an unreachable one comes back with `error`. */
  read(cli?: string): Promise<RemoteRead>
  /** Asks Orca to show a workspace of a paired environment. */
  open(envId: string, selector: string, cli?: string): Promise<void>
  /** Opens the Home chat of a bot of a paired server, in that server's Orca; false when the bot has no Home chat. */
  openBot(envId: string, bot: string, cli?: string): Promise<boolean>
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
export function sourcesFromPs(envId: string, result: unknown): Source[] {
  const rows = (result as { worktrees?: PsRow[] } | null)?.worktrees
  if (!Array.isArray(rows)) return []
  const sources: Source[] = []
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
      hostId: `runtime:${envId}`,
      status: {
        state: (row.status && STATES.has(row.status) ? row.status : 'inactive') as NonNullable<WorkspaceRow['status']>['state'],
        unread: row.unread === true,
        terminalCount: row.liveTerminalCount ?? 0,
        lastActivityAt: row.lastActivityAt || null
      }
    }
    sources.push({ env: envId, ws, agents: agentsOf(row), agentsKnown: Array.isArray(row.agents), bot })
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

export function createCliRemote(defaultCli: string = resolveCli(), run: CliRun = runCli): RemoteSource {
  return {
    async read(override) {
      const cli = override?.trim() || defaultCli
      const listed = (await run(cli, ['environment', 'list'])) as { environments?: { id: string; name: string }[] }
      const paired = listed.environments ?? []
      const sources: Source[] = []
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
    async openBot(envId, bot, override) {
      const cli = override?.trim() || defaultCli
      const listed = (await run(cli, ['bot', 'chats', '--bot', bot, '--environment', envId])) as { chats?: { id: string; title?: string }[] }
      const home = listed.chats?.find((c) => c.title === 'Home')
      if (!home) return false
      await run(cli, ['bot', 'chats', 'open', home.id, '--bot', bot, '--environment', envId, '--focus'])
      return true
    },
    async showPanel(override) {
      await run(override?.trim() || defaultCli, ['plugin', 'open', PANEL_PLUGIN, '--panel', 'focus'])
    },
    async open(envId, selector, override) {
      await run(override?.trim() || defaultCli, ['worktree', 'activate', '--environment', envId, '--worktree', selector])
    }
  }
}
