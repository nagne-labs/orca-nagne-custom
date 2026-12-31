import { createRequire } from 'node:module'

export type RevealTarget = {
  executionHostId: string
  worktreeId: string
  tabId: string
  leafId?: string
}

export type DesktopReveal = (target: RevealTarget) => Promise<boolean>

type DesktopClient = {
  call(method: 'terminal.reveal', target: RevealTarget): Promise<{ result?: { reveal?: { navigated?: boolean } } }>
  call(method: 'worktree.ps', target: { limit: number }): Promise<{ result: unknown }>
  call(method: 'files.stat', target: { worktree: string; relativePath: string }): Promise<{ result: unknown }>
  call(method: 'terminal.list', target: {
    limit: number; includeVisualLayouts: false; worktree?: string; includePreview?: false
  }): Promise<{ result: unknown }>
  call(method: 'plugins.open', target: { pluginKey: string; panelId: string }): Promise<unknown>
  call(method: 'agentSession.reveal', target: { sessionId: string; navigation?: 'caller' }): Promise<{ result?: { ok?: boolean } }>
}

/** Selects an agent's chat tab on the host that runs it; false when the chat is gone or cannot be shown. */
export type ChatReveal = (env: string, sessionId: string) => Promise<boolean>
type ClientModule = {
  RuntimeClient: new (profile: undefined, timeout: number, pairing: null, environment: string | null) => DesktopClient
}
type EnvironmentStoreModule = {
  environmentStoreRunsInline(): boolean
  useInlineEnvironmentStoreForCli(): void
}

/**
 * The `resources` folder of the Orca this worker runs in, with forward slashes. Orca names it in
 * ORCA_APP_RESOURCES_PATH when it runs plugins on its bundled runtime
 * (`resources/runtime/bun-aot/orca-runtime`), which is not the app's own executable. Otherwise it is
 * derived from the executable's path; null outside an Orca app.
 */
export function resourcesPath(execPath: string, platform: string, named?: string): string | null {
  const given = named?.trim().replaceAll('\\', '/').replace(/\/+$/, '')
  if (given && /^(\/|[a-z]:\/)/i.test(given)) return given
  const path = execPath.replaceAll('\\', '/')
  const contents = path.indexOf('.app/Contents/')
  if (platform === 'darwin') return contents > 0 ? path.slice(0, contents) + '.app/Contents/Resources' : null
  const runtime = path.lastIndexOf('/resources/runtime/bun-aot/')
  if (runtime > 0) return path.slice(0, runtime) + '/resources'
  if ((platform === 'win32' && /\/orca\.exe$/i.test(path)) || (platform === 'linux' && /\/orca$/i.test(path))) {
    return path.slice(0, path.lastIndexOf('/')) + '/resources'
  }
  return null
}

/** Resolve only the running desktop's own module, never code next to a user-configured CLI. */
export function desktopClientPath(resources = resourcesPath(process.execPath, process.platform, process.env.ORCA_APP_RESOURCES_PATH)): string | null {
  return resources && resources + '/app.asar.unpacked/out/cli/runtime/client.js'
}

/**
 * Orca 1.4.305's paired-terminal-desktop-reveal uses this local-only RPC. The worker inherits
 * ORCA_USER_DATA_PATH for the running profile. Navigation always uses the local client.
 * Load lazily so an incompatible desktop never breaks the rest of Focus.
 */
function desktop(timeout: number, environment: string | null = null): DesktopClient {
  const path = desktopClientPath()
  if (!path) throw new Error('Open Focus in the Orca desktop app to switch workspaces.')
  try {
    const { RuntimeClient } = createRequire(process.execPath)(path) as ClientModule
    return new RuntimeClient(undefined, timeout, null, environment)
  } catch {
    throw new Error('Orca desktop client unavailable. Check your Orca installation.')
  }
}

export const revealOnDesktop: DesktopReveal = async (target) => {
  const answer = await desktop(12_000).call('terminal.reveal', target)
  return answer.result?.reveal?.navigated === true
}

/** Tab labels are supplemental. A slow or unavailable terminal list must not stall a refresh. */
export async function inventory(worktrees: Promise<unknown>, tabs: Promise<unknown>) {
  const optional = tabs.catch(() => null)
  const result = await worktrees
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const titles = await Promise.race([optional, new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 120)
    })])
    return {
      worktrees: (result as { worktrees?: unknown } | null)?.worktrees,
      terminals: (titles as { terminals?: unknown } | null)?.terminals
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Same local reads and panel command as the bundled CLI, without starting a process per call. */
function readActivity(client: DesktopClient) {
  return inventory(
    client.call('worktree.ps', { limit: 500 }).then((r) => r.result),
    client.call('terminal.list', { limit: 500, includeVisualLayouts: false }).then((r) => r.result)
  )
}

export async function readDesktopActivity(): Promise<unknown> {
  return readActivity(desktop(1500))
}

/** The plugin host's id-only list cannot distinguish a sleeping agent pane from a live shell. */
export function readLocalTerminals(worktree: string): Promise<unknown> | undefined {
  if (!desktopClientPath()) return
  return desktop(3000).call('terminal.list', {
    worktree, limit: 500, includeVisualLayouts: false, includePreview: false
  }).then((r) => r.result)
}

/** Use the bundled CLI's own saved-environment lookup, exactly as its entry point does.
 * The packaged CLI does not ship a separate environment-store worker. Older bundles
 * without the inline entry point use the ordinary CLI instead. */
function pairedClient(id: string): DesktopClient | null {
  const path = desktopClientPath()
  if (!path || !id || id === 'local') return null
  try {
    const store = createRequire(process.execPath)(path.replace('cli/runtime/client.js',
      'shared/remote-runtime/host-store/runtime-environment-store-execution.js')) as EnvironmentStoreModule
    if (!store.environmentStoreRunsInline()) store.useInlineEnvironmentStoreForCli()
    return desktop(3500, id)
  } catch {
    return null
  }
}

/**
 * A structured (headless) agent has no terminal; its chat is the `agent-session:<id>` tab. Orca's
 * own chat links call `agentSession.reveal`: the host republishes that tab and selects it, and it
 * refuses when the chat is gone. A paired host selects it for this machine (`caller`) without
 * moving its own window. Read from Orca 1.4.x's bundle.
 */
export const revealChatOnHost: ChatReveal = async (env, sessionId) => {
  try {
    const client = env === 'local' ? desktop(5000) : pairedClient(env)
    if (!client) return false
    const answer = await client.call('agentSession.reveal', { sessionId, ...(env === 'local' ? {} : { navigation: 'caller' as const }) })
    return answer.result?.ok === true
  } catch {
    return false
  }
}

export function readPairedActivity(id: string): Promise<unknown> | null {
  const client = pairedClient(id)
  return client && readActivity(client)
}

/** A missing git executable, inaccessible drive, or failed connection is not proof of a missing folder. */
export async function missingWorkspaceRoot(env: string, worktree: string, path: string): Promise<boolean> {
  try {
    const client = env === 'local' ? desktop(3000) : pairedClient(env)
    if (client) await client.call('files.stat', { worktree, relativePath: '' })
  } catch (error) {
    if (!(error instanceof Error)) return false
    const missing = /^ENOENT: no such file or directory, l?stat '(.+)'$/.exec(error.message)?.[1]
    return !!missing && missing.replaceAll('\\', '/') === path.replaceAll('\\', '/')
  }
  return false
}

export async function showOnDesktop(pluginKey: string): Promise<void> {
  await desktop(3000).call('plugins.open', { pluginKey, panelId: 'focus' })
}
