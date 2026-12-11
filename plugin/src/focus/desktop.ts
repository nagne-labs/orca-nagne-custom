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
}
type ClientModule = {
  RuntimeClient: new (profile: undefined, timeout: number, pairing: null, environment: null) => DesktopClient
}

/** Resolve only the running desktop's own module, never code next to a user-configured CLI. */
export function desktopClientPath(execPath: string, platform: string): string | null {
  const path = execPath.replaceAll('\\', '/')
  const client = 'app.asar.unpacked/out/cli/runtime/client.js'
  const contents = path.indexOf('.app/Contents/')
  if (platform === 'darwin' && contents > 0) return path.slice(0, contents) + '.app/Contents/Resources/' + client
  if ((platform === 'win32' && /\/orca\.exe$/i.test(path)) || (platform === 'linux' && /\/orca$/i.test(path))) {
    return path.slice(0, path.lastIndexOf('/')) + '/resources/' + client
  }
  return null
}

/**
 * Orca 1.4.305's paired-terminal-desktop-reveal uses this local-only RPC. The worker inherits
 * ORCA_USER_DATA_PATH for the running profile. Explicit nulls disable BOTH forms of pairing.
 * Load lazily so an incompatible desktop never breaks the rest of Focus.
 */
export const revealOnDesktop: DesktopReveal = async (target) => {
  const path = desktopClientPath(process.execPath, process.platform)
  if (!path) throw new Error('Open Focus in the Orca desktop app to switch workspaces.')
  let desktop: DesktopClient
  try {
    const { RuntimeClient } = createRequire(process.execPath)(path) as ClientModule
    desktop = new RuntimeClient(undefined, 12_000, null, null)
  } catch {
    throw new Error('Orca desktop client unavailable. Check your Orca installation.')
  }
  const answer = await desktop.call('terminal.reveal', target)
  return answer.result?.reveal?.navigated === true
}
