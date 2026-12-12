// Only a confirmed, live set of terminal handles may be stopped. The panel supplies a
// workspace id once, then opaque tokens. It never chooses the host, CLI, path or handles.
import { randomUUID } from 'node:crypto'
import type { CloseAction, CloseResult, CloseReview, RemovalIssue } from '../protocol'
import { LOCAL_ENV, type Source } from './model'
import { resolveCli, runCli, selectorOf, type CliRun } from './remote'

export type CloseTarget = {
  id: string
  env: string
  machine: string
  title: string
  path: string
  selector: string
  worktreeId: string
  cli: string
  checkoutBranch?: string
}

const branchName = (branch?: string | null) => branch?.replace(/^refs\/heads\//, '').trim() ?? ''
const protectedBranch = (name: string) => name.toLowerCase() === 'main'

export function closeTarget(source: Source, machine: string, title: string, cli: string): CloseTarget | null {
  const { env, ws, worktreeId } = source
  if (source.bot || ws.kind !== 'worktree' || !worktreeId || !ws.path) return null
  if (env === LOCAL_ENV ? ws.hostId !== 'local' : ws.hostId !== `runtime:${encodeURIComponent(env)}`) return null
  const address = env === LOCAL_ENV ? ws.id : selectorOf(env, ws.id)
  const selector = address.startsWith('identity:') ? address : `id:${worktreeId}`
  const branch = branchName(ws.branch)
  const checkoutBranch = source.isMainWorktree === false && selector.startsWith('identity:') &&
    !protectedBranch(branch) ? branch : undefined
  if (!ws.status?.terminalCount && checkoutBranch === undefined) return null
  return { id: ws.id, env, machine, title, path: ws.path, selector, worktreeId, cli: cli || resolveCli(), checkoutBranch }
}

type Pane = {
  handle: string; ptyId: string; incarnationId: string; tabId: string; leafId: string
  worktreeId: string; executionHostId: string; orphaned: boolean; connected: boolean; title?: string
}
type Session = {
  target: CloseTarget; token: string; phase: 'review' | 'final'; expires: number
  checkout?: string; action?: CloseAction
  panes: { handle: string; identity: string; name: string }[]
}
const changed = () => new Error('Terminal selection changed or expired. Review the workspace again.')

/** Orca may return Git porcelain instead of its generic refusal. Interpret only the
 * diagnostic after the reviewed path. Never forward whole CLI errors or retry removal. */
function removalIssue(error: unknown, path: string): RemovalIssue | undefined {
  if (!(error instanceof Error)) return
  const prefix = `Failed to delete worktree at ${path}. `
  const start = error.message.indexOf(prefix)
  const detail = start < 0 ? error.message : error.message.slice(start + prefix.length).trimStart()
  if (start >= 0) {
    const row = /^(\?\?|[MADRCUT]{1,2}) +([^\r\n]+)/.exec(detail)
    if (row) {
      const example = row[2]!.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 96)
      return { reason: row[1] === '??' ? 'untracked' : 'changes', example }
    }
  }
  if (/worktree is locked by git|cannot remove a locked working tree/i.test(detail)) return { reason: 'locked' }
  if (/working trees containing submodules|it contains submodules/i.test(detail)) return { reason: 'submodules' }
  if (/failed to physically stop every PTY|physical PTY teardown|running agent sessions/i.test(detail)) return { reason: 'sessions' }
  if (/worktree deletion already in progress/i.test(detail)) return { reason: 'pending' }
  if (/a different checkout is now at/i.test(detail)) return { reason: 'replaced' }
  if (/worktree has uncommitted or untracked changes|contains modified or untracked files/i.test(detail)) return { reason: 'changes' }
}

/** Verify the checkout on its own host, including the Git result and branch-preservation support. */
async function checkoutStamp(target: CloseTarget, run: CliRun): Promise<string> {
  const scope = ['--environment', target.env]
  const [status, show] = await Promise.all([
    run(target.cli, ['status', ...scope]),
    run(target.cli, ['worktree', 'show', ...scope, '--worktree', target.selector])
  ])
  const runtime = (status as { runtime?: { runtimeId?: string; capabilities?: string[] } })?.runtime
  const ws = (show as { worktree?: {
    id?: string; identity?: { key?: string }; instanceId?: string; hostId?: string; path?: string
    head?: string; branch?: string; isMainWorktree?: boolean; isArchived?: boolean
    git?: { isMainWorktree?: boolean; branch?: string; path?: string }
  } })?.worktree
  const branch = branchName(ws?.branch)
  if (!runtime?.runtimeId || !runtime.capabilities?.includes('worktree.remove-branch-policy.v1') ||
      !ws?.instanceId || ws.hostId !== 'local' || ws.id !== target.worktreeId ||
      !ws.identity?.key || `identity:${ws.identity.key}` !== target.selector ||
      ws.path !== target.path || ws.git?.path !== ws.path || ws.isArchived !== false ||
      ws.isMainWorktree !== false || ws.git.isMainWorktree !== false || protectedBranch(branch) ||
      typeof ws.branch !== 'string' || typeof ws.git.branch !== 'string' ||
      branch !== target.checkoutBranch || branchName(ws.git.branch) !== branch) throw changed()
  return JSON.stringify([runtime.runtimeId, ws.instanceId, ws.id, ws.path, branch, ws.head])
}

async function list(target: CloseTarget, run: CliRun): Promise<Session['panes']> {
  const result = await run(target.cli, ['terminal', 'list', '--environment', target.env,
    '--worktree', target.selector, '--limit', '500']) as { terminals?: Pane[]; totalCount?: number; truncated?: boolean }
  const rows = result?.terminals
  if (!Array.isArray(rows) || result.truncated !== false || rows.length !== result.totalCount) throw changed()
  const handles = new Set<string>()
  const panes = rows.map((row) => {
    if (!row || row.worktreeId !== target.worktreeId || row.executionHostId !== 'local' ||
        row.orphaned !== false || row.connected !== true || !/^term_[a-z0-9-]+$/i.test(row.handle) ||
        handles.has(row.handle) || !row.ptyId || !row.incarnationId || !row.tabId || !row.leafId) throw changed()
    handles.add(row.handle)
    const identity = JSON.stringify([row.handle, row.incarnationId, row.ptyId, row.tabId, row.leafId])
    return { handle: row.handle, identity, name: row.title?.trim().slice(0, 80) || 'Terminal' }
  })
  return panes.sort((a, b) => a.handle.localeCompare(b.handle))
}

export function createCloser(lookup: (id: string) => CloseTarget | undefined, now: () => number, run = runCli) {
  let session: Session | undefined
  let busy = false
  function check(s: Session): void {
    if (now() >= s.expires || JSON.stringify(lookup(s.target.id)) !== JSON.stringify(s.target)) throw changed()
  }
  function take(token: string, phase: Session['phase']): Session {
    const s = session
    if (!s || s.token !== token || s.phase !== phase || busy) throw changed()
    session = undefined
    check(s)
    return s
  }
  return {
    async review(id: string): Promise<CloseReview> {
      if (busy) throw changed()
      session = undefined
      const target = lookup(id)
      if (!target) throw changed()
      busy = true
      try {
        const [panes, checkout] = await Promise.all([
          list(target, run),
          target.checkoutBranch !== undefined ? checkoutStamp(target, run).catch(() => undefined) : undefined
        ])
        if (!panes.length && !checkout) throw changed()
        const token = randomUUID()
        const s: Session = { target, panes, checkout, token, phase: 'review', expires: now() + 60_000 }
        check(s)
        session = s
        const { machine, title, path } = target
        return { token, machine, title, path, count: panes.length, names: panes.slice(0, 3).map((p) => p.name),
          ...(checkout ? { checkoutBranch: target.checkoutBranch } : {}) }
      } finally {
        busy = false
      }
    },
    cancel(token: string) {
      if (session?.token === token) session = undefined
    },
    confirm(token: string, action: CloseAction) {
      const s = take(token, 'review')
      if (action === 'remove' ? !s.checkout : action !== 'stop' || !s.panes.length) throw changed()
      session = { ...s, action, phase: 'final', token: randomUUID() }
      return { token: session.token }
    },
    async execute(token: string): Promise<CloseResult> {
      const s = take(token, 'final')
      const { target, panes } = s
      busy = true
      let closed = 0
      let uncertain = false
      try {
        if (s.action === 'remove') {
          const [checkout, live] = await Promise.all([checkoutStamp(target, run), list(target, run)])
          check(s)
          if (!s.checkout || checkout !== s.checkout || live.length !== panes.length ||
              live.some((p, i) => p.identity !== panes[i]?.identity)) throw changed()
          // Orca handles dirty checkout protection and shutdown together. Never stop terminals
          // in advance of this check, force removal, delete the branch, or run project hooks.
          try {
            const receipt = await run(target.cli, ['worktree', 'rm', '--environment', target.env,
              '--worktree', target.selector]) as { removed?: boolean; removing?: boolean; branchDeleted?: boolean; replacementCheckoutAtPath?: boolean }
            const removed = receipt?.removed === true && !receipt.removing &&
              receipt.branchDeleted === false && !receipt.replacementCheckoutAtPath
            const issue: RemovalIssue | undefined = receipt?.replacementCheckoutAtPath ? { reason: 'replaced' }
              : receipt?.removing ? { reason: 'pending' } : undefined
            return { removed, uncertain: !removed, total: panes.length, closed: removed ? panes.length : 0, ...(issue && { issue }) }
          } catch (error) {
            const issue = removalIssue(error, target.path)
            return { removed: false, uncertain: true, total: panes.length, closed: 0, ...(issue && { issue }) }
          }
        }
        // A new pane must never be swept up by a wildcard close. Recheck each remaining
        // set so a replacement PTY in a long-running multi-pane close stops the operation.
        for (const pane of panes) {
          const remaining = await list(target, run)
          check(s)
          if (remaining.length !== panes.length - closed ||
              remaining.some((p, i) => p.identity !== panes[i + closed]?.identity)) throw changed()
          uncertain = true
          const answer = await run(target.cli, ['terminal', 'close', '--environment', target.env,
            '--terminal', pane.handle]) as { close?: { handle?: string; ptyKilled?: boolean } }
          if (answer?.close?.handle !== pane.handle || answer.close.ptyKilled !== true) break
          closed++
          uncertain = false
        }
      } catch (error) {
        if (!closed && !uncertain) throw error
      } finally {
        busy = false
      }
      return { closed, total: panes.length, uncertain }
    }
  }
}
