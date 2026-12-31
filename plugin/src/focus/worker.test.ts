import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import { HEADLESS_SESSION, headlessPsRow, psResult } from './fixtures'
import { createCliRemote, remoteId, sourcesFromPs, type CliRun, type RemoteRead, type RemoteSource } from './remote'
import { activateFocus, statusBarText } from './worker'
import type { FocusItem } from './model'
import type { ChatReveal } from './desktop'

/** Only idle rows old enough to fold. */
const quietOf = (s?: { older: FocusItem[] }) => (s ? [...s.older] : [])

let worker: TestWorker | undefined
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
})

const LAST = Date.now() - 60 * 60_000
const THREE_DAYS = 72 * 60 * 60_000
// Freeze time for tests which intentionally put the recorded paired worktrees in Quiet.
const afterSample = () => 1_797_500_000_000

function row(state: string, unread: boolean, extra: Record<string, unknown> = {}) {
  return {
    id: 'ws-1',
    kind: 'worktree',
    name: 'Fix login',
    project: 'api',
    projectId: 'p-api',
    path: '/work/api/fix-login',
    branch: 'fix-login',
    hostId: 'local',
    status: { state, unread, terminalCount: 1, lastActivityAt: LAST },
    ...extra
  }
}
const bot = (id: string, name: string, state = 'inactive') =>
  row(state, false, { id, name, kind: 'folder', project: null, projectId: null, path: `/Users/me/.orca/bots/${id}`, hostId: null })
const list = (...workspaces: unknown[]) => ({ workspaces, truncated: false })
const agents = { agents: [{ terminalId: 't1', title: 'claude', agent: 'claude', state: 'working', stateStartedAt: 900, task: { title: 'Fix the login bug' } }] }

/** The worker as `src/worker.ts` starts it, with a stand-in for the paired environments. */
async function start(options: {
  settings?: Record<string, unknown>
  storage?: Record<string, unknown>
  remote?: RemoteSource
  terminalCli?: CliRun
  now?: () => number
  activity?: () => Promise<unknown>
  chat?: ChatReveal
  workspaces?: unknown
  projects?: unknown[]
} = {}) {
  const host = mockHost({
    results: {
      'workspace.list': options.workspaces ?? list(row('working', false)),
      'agents.list': agents,
      'workspace.open': { opened: true },
      'project.list': { projects: options.projects ?? [], truncated: false }
    },
    settings: (options.settings ?? {}) as never,
    storage: (options.storage ?? {}) as never
  })
  let feature: { dispose(): void } | undefined
  worker = await mountWorker(
    {
      default: (orca: OrcaWorkerApi) => {
        feature = activateFocus(orca, { remote: options.remote, activity: options.activity, chat: options.chat, now: options.now, terminalCli: options.terminalCli })
      },
      deactivate: () => feature?.dispose()
    },
    { host }
  )
  // Orca sends every new subscriber the current context (none here); let it land before a test's own.
  await worker.emit('workspace.changed', { context: null })
  return host
}

const fresh = () => worker!.request('focus.list', { refresh: true })
function lastButton(id: string) {
  const updates = worker!.host.callsOf('statusBar.update') as { id: string; text?: string; visible?: boolean; tooltip?: string }[]
  return updates.filter((u) => u.id === id).at(-1)
}
/** Orca shows this workspace now, as when you click it in the sidebar. */
const focus = (workspaceId: string) => worker!.emit('workspace.changed', { context: { workspaceId, branch: 'b', displayName: workspaceId, terminals: [] } })

function fakeRemote(read: (cli?: string) => Promise<RemoteRead>) {
  const shown: (string | undefined)[] = []
  const opened: string[] = []
  const remote: RemoteSource = {
    read,
    open: async (source) => {
      opened.push(source.ws.id)
      return true
    },
    showPanel: async (cli) => {
      shown.push(cli)
    }
  }
  return { remote, shown, opened }
}
const workEnv = { id: 'e-work', name: 'orca-Work', error: null }

test('zero skips the gray dot but a recently opened workspace stays listed', async () => {
  const host = await start({ settings: { seenLingerMinutes: 0 } })
  await focus('elsewhere')
  let snap = await fresh()
  assert.equal(snap.environments[0]?.active[0]?.status, 'working')
  assert.equal(snap.environments[0]?.active[0]?.summary, 'Fix the login bug')
  assert.equal(snap.environments[0]?.active[0]?.title, 'api · Fix login')

  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('done', true)))
  snap = await fresh()
  assert.equal(snap.counts.done, 1)
  const bar = host.callsOf('statusBar.update').at(-1) as unknown as { tone: string }
  assert.equal(bar.tone, 'success')
  assert.equal(host.callsOf('notifications.show').length, 0)

  // The owner opened it: Orca clears unread.
  host.respond('workspace.list', list(row('inactive', false)))
  await focus('ws-1')
  snap = await fresh()
  assert.deepEqual(snap.environments[0]?.active.map((i) => [i.id, i.status]), [['ws-1', 'idle']])
  assert.deepEqual(quietOf(snap.environments[0]), [])
  assert.deepEqual(worker!.refusals, [])
})

test('linger keeps an opened row as seen', async () => {
  const host = await start({ settings: { seenLingerMinutes: 10 } })
  await focus('elsewhere')
  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('done', true)))
  await fresh()
  host.respond('workspace.list', list(row('inactive', false)))
  await focus('ws-1')
  const snap = await fresh()
  assert.equal(snap.environments[0]?.active[0]?.status, 'seen')
})

/** An agent works, then stops, and Orca turns on no unread flag (what Orca 1.4.304 does). */
async function workThenStop(host: Awaited<ReturnType<typeof start>>) {
  await fresh()
  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('inactive', false)))
  return fresh()
}
const statusOfRow = (snap: Awaited<ReturnType<typeof fresh>>) => [...snap.environments[0]!.active, ...quietOf(snap.environments[0])].map((i) => i.status)

test('an agent that stops shows as done without any unread flag, until you go to its workspace', async () => {
  const host = await start()
  await focus('elsewhere')
  let snap = await workThenStop(host)
  assert.deepEqual(statusOfRow(snap), ['done'])
  assert.equal(snap.counts.done, 1)
  assert.equal((host.callsOf('statusBar.update').at(-1) as unknown as { tone: string }).tone, 'success')

  // Still done on a later refresh: nothing opened it.
  assert.deepEqual(statusOfRow(await fresh()), ['done'])

  await focus('ws-1')
  snap = await fresh()
  assert.deepEqual(statusOfRow(snap), ['seen'])
  assert.equal(snap.counts.done, 0)
})

test('opening a completion leaves it available for another visit across refreshes and restarts', async () => {
  const host = await start()
  const done = (await workThenStop(host)).environments[0]!.active[0]!
  assert.equal(done.status, 'done')
  await worker!.request('focus.open', { id: 'ws-1' })
  const opened = await fresh()
  const retained = opened.environments[0]!.active[0]!
  assert.equal(retained.status, 'seen')
  assert.equal(retained.since, done.since)
  assert.equal(opened.counts.done, 0)
  assert.equal(lastButton('focus-1')?.visible, false)
  await focus('elsewhere')
  assert.deepEqual(statusOfRow(await fresh()), ['seen'])
  const storage = host.data().storage
  await worker!.deactivate()
  const again = await start({ storage, workspaces: list(row('inactive', false)) })
  again.respond('agents.list', { agents: [] })
  assert.equal((await fresh()).environments[0]!.active[0]!.seenAt, retained.seenAt)
  await worker!.request('focus.open', { id: 'ws-1' })
  assert.deepEqual(statusOfRow(await fresh()), ['seen'])
  const cleared = await worker!.request('focus.dismissSeen', { id: 'ws-1', seenAt: retained.seenAt! })
  assert.deepEqual(cleared.environments[0]!.active.map((i) => i.status), ['idle'])
  assert.deepEqual(cleared.environments[0]!.older, [])
  assert.deepEqual(statusOfRow(await fresh()), ['idle'])
  assert.deepEqual(again.callsOf('workspace.open'), [{ workspaceId: 'ws-1' }])
})

test('a shortcut keeps the opened row at its previous position even when unread clears on open', async () => {
  const other = row('working', false, { id: 'busy' })
  const host = await start({ workspaces: list(row('done', true), other), settings: { statusBarShortcuts: 1 } })
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) =>
    workspaceId === 'busy' ? agents : { agents: [{ ...agents.agents[0], state: 'done' }] })
  const before = (await fresh()).environments[0]!.active
  assert.equal(before[0]!.id, 'ws-1')
  await worker!.command('focus.go1')
  host.respond('workspace.list', list(row('inactive', false), other))
  const after = (await fresh()).environments[0]!.active
  assert.deepEqual(after.map((i) => [i.id, i.status]), [['ws-1', 'seen'], ['busy', 'working']])
  assert.equal(after[0]!.summary, before[0]!.summary)
  assert.equal(lastButton('focus-1')?.text, '● Fix login')
})

test('retained work resumes in place and a stale dismissal cannot hide a new completion', async () => {
  const host = await start({ settings: { seenLingerMinutes: -1 } })
  await workThenStop(host)
  await worker!.request('focus.open', { id: 'ws-1' })
  const seenAt = (await fresh()).environments[0]!.active[0]!.seenAt!
  host.respond('workspace.list', list(row('working', false)))
  host.respond('agents.list', agents)
  assert.deepEqual(statusOfRow(await fresh()), ['working'])
  assert.equal((await workThenStop(host)).counts.done, 1)
  assert.deepEqual(statusOfRow(await worker!.request('focus.dismissSeen', { id: 'ws-1', seenAt })), ['done'])
  await worker!.request('focus.open', { id: 'ws-1' })
  const current = (await fresh()).environments[0]!.active[0]!.seenAt!
  assert.deepEqual(statusOfRow(await worker!.request('focus.dismissSeen', { id: 'ws-1', seenAt: current - 1 })), ['seen'])
  host.respond('workspace.list', list(row('inactive', false, { status: { state: 'inactive', unread: false, terminalCount: 0, lastActivityAt: LAST } })))
  assert.deepEqual(statusOfRow(await fresh()), ['idle'])
})

test('an unsuccessful shortcut does not clear a finished mark', async () => {
  const host = await start()
  await workThenStop(host)
  host.respond('workspace.open', () => { throw new Error('could not open') })
  await assert.rejects(worker!.command('focus.go1'), /could not open/)
  assert.equal((await fresh()).counts.done, 1)
})

test('a workspace that finished on screen stays done until you leave it', async () => {
  const host = await start()
  await focus('ws-1')
  assert.deepEqual(statusOfRow(await workThenStop(host)), ['done'])
  await focus('elsewhere')
  assert.deepEqual(statusOfRow(await fresh()), ['idle'])
})

test('a done mark survives a restart of the worker', async () => {
  const host = await start()
  await workThenStop(host)
  const kept = host.data().storage
  await worker!.deactivate()
  worker = undefined
  const again = mockHost({
    results: { 'workspace.list': list(row('inactive', false)), 'agents.list': { agents: [] }, 'project.list': { projects: [], truncated: false } },
    storage: kept as never
  })
  let feature: { dispose(): void } | undefined
  worker = await mountWorker({ default: (orca: OrcaWorkerApi) => void (feature = activateFocus(orca)), deactivate: () => feature?.dispose() }, { host: again })
  assert.deepEqual(statusOfRow(await fresh()), ['done'])
})

test('an agent that starts again is working, not done', async () => {
  const host = await start()
  await workThenStop(host)
  host.respond('agents.list', agents)
  host.respond('workspace.list', list(row('working', false)))
  assert.deepEqual(statusOfRow(await fresh()), ['working'])
  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('inactive', false)))
  assert.deepEqual(statusOfRow(await fresh()), ['done'])
})

test('notifies once when an agent finishes, if the setting is on', async () => {
  const host = await start({ settings: { notifyOnDone: true } })
  await fresh()
  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('done', true)))
  await fresh()
  await fresh()
  const shown = host.callsOf('notifications.show')
  assert.equal(shown.length, 1)
  assert.match((shown[0] as unknown as { title: string }).title, /Fix login/)
})

const ticket = (item: FocusItem) => ({ id: item.id, token: item.completion! })

test('a batch clears only its finished rows, leaves working and waiting rows alone and never navigates', async () => {
  const host = await start({ workspaces: list(
    row('done', true, { id: 'a' }), row('done', true, { id: 'b' }), row('done', true, { id: 'c' }),
    row('working', false, { id: 'w' }), row('permission', false, { id: 'p' })
  ) })
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) =>
    ['w', 'p'].includes(workspaceId) ? agents : { agents: [] })
  const items = (await fresh()).environments[0]!.active.filter((i) => i.status === 'done' && i.id !== 'c').map(ticket)
  assert.equal(items.length, 2)
  const next = await worker!.request('focus.markSeen', { items: [...items, { id: 'p', token: 0 }, { id: 'missing', token: 0 }] })
  assert.deepEqual(next.counts, { done: 1, input: 1, working: 1, seen: 0 })
  assert.deepEqual(next.environments[0]!.active.filter((i) => i.status === 'idle').map((i) => i.id).sort(), ['a', 'b'])
  assert.deepEqual(next.environments[0]!.older, [])
  assert.deepEqual(next.environments[0]!.active.filter((i) => i.status === 'done').map((i) => i.id), ['c'])
  assert.equal((await fresh()).counts.done, 1)
  assert.deepEqual(host.callsOf('workspace.open'), [])
  assert.deepEqual(host.callsOf('notifications.show'), [])
})

test('acknowledging a remembered stop honors the seen linger and a new run gets a new completion', async () => {
  const host = await start({ settings: { seenLingerMinutes: 15 } })
  const item = (await workThenStop(host)).environments[0]!.active[0]!
  const items = [ticket(item)]
  assert.equal((await worker!.request('focus.markSeen', { items })).counts.seen, 1)
  host.respond('agents.list', agents)
  host.respond('workspace.list', list(row('working', false)))
  const again = (await workThenStop(host)).environments[0]!.active[0]!
  assert.notEqual(again.completion, item.completion)
  assert.equal((await worker!.request('focus.markSeen', { items })).counts.done, 1)
})

test('a persistent unread flag stays acknowledged after restart and new activity is visible', async () => {
  const workspaces = list(row('done', true))
  const host = await start({ workspaces })
  host.respond('agents.list', { agents: [] })
  const items = (await fresh()).environments[0]!.active.map(ticket)
  assert.equal((await worker!.request('focus.markSeen', { items })).counts.done, 0)
  const storage = host.data().storage
  await worker!.deactivate()
  const again = await start({ workspaces, storage })
  again.respond('agents.list', { agents: [] })
  assert.equal((await fresh()).counts.done, 0)
  again.respond('workspace.list', list(row('done', true, { status: { state: 'done', unread: true, terminalCount: 1, lastActivityAt: LAST + 500 } })))
  const newer = await fresh()
  assert.equal(newer.counts.done, 1)
  assert.notEqual(newer.environments[0]!.active[0]!.completion, items[0]!.token)
})

test('bulk acknowledgement rechecks the latest state even without an intervening refresh', async () => {
  const host = await start({ workspaces: list(row('done', true)) })
  host.respond('agents.list', { agents: [] })
  const items = (await fresh()).environments[0]!.active.map(ticket)
  host.respond('workspace.list', list(row('done', true, { status: { state: 'done', unread: true, terminalCount: 1, lastActivityAt: LAST + 10 } })))
  assert.equal((await worker!.request('focus.markSeen', { items })).counts.done, 1)
  host.respond('agents.list', agents)
  host.respond('workspace.list', list(row('working', false)))
  assert.equal((await worker!.request('focus.markSeen', { items })).counts.working, 1)
})

test('remote bulk acknowledgement skips a lost connection and clears only after a successful read', async () => {
  let offline = false
  const { remote } = fakeRemote(async () => {
    if (offline) throw new Error('temporarily offline')
    const sources = sourcesFromPs(workEnv.id, psResult).filter((s) => s.bot)
    return { envs: [workEnv], sources }
  })
  const host = await start({ remote, workspaces: list() })
  const items = (await fresh()).bots.folded.map(ticket)
  offline = true
  await worker!.request('focus.markSeen', { items })
  offline = false
  assert.equal((await fresh()).bots.folded[0]?.status, 'done')
  assert.equal((await worker!.request('focus.markSeen', { items })).bots.folded[0]?.status, 'idle')
  assert.deepEqual(host.callsOf('workspace.open'), [])
})

test('input notifications default off, skip existing waits on enable, and fire once on each new wait', async () => {
  const host = await start({ workspaces: list(row('permission', false)) })
  await fresh()
  host.respond('settings.get', { settings: { notifyOnInput: true } })
  await fresh()
  assert.deepEqual(host.callsOf('notifications.show'), [])
  for (const n of [1, 2]) {
    host.respond('workspace.list', list(row('working', false)))
    await fresh()
    host.respond('workspace.list', list(row('permission', false)))
    await fresh()
    await fresh()
    const notices = host.callsOf('notifications.show') as { title: string }[]
    assert.equal(notices.length, n)
    assert.match(notices.at(-1)!.title, /Fix login needs your input/)
  }
})

test('input alerts survive a restart and a paired outage without duplicate notifications', async () => {
  let offline = false
  const { remote } = fakeRemote(async () => {
    if (offline) throw new Error('temporarily offline')
    const sources = sourcesFromPs(workEnv.id, psResult)
    sources.find((s) => s.ws.status?.state === 'working')!.ws.status!.state = 'permission'
    return { envs: [workEnv], sources }
  })
  const options = { remote, settings: { notifyOnInput: true }, workspaces: list() }
  const host = await start(options)
  await fresh()
  assert.equal(host.callsOf('notifications.show').length, 1)
  const storage = host.data().storage
  await worker!.deactivate()
  offline = true
  const again = await start({ ...options, storage })
  await fresh()
  offline = false
  assert.equal((await fresh()).counts.input, 1)
  assert.deepEqual(again.callsOf('notifications.show'), [])
})

test('age is rechecked on refresh and unpin, and new activity brings a workspace back', async () => {
  let now = LAST + THREE_DAYS - 1
  const host = await start({ workspaces: list(row('inactive', false)), now: () => now })
  const pin = (pinned: boolean) => worker!.request('focus.pin', { id: 'ws-1', pinned })
  assert.equal((await fresh()).environments[0]!.active.length, 1)
  await pin(true)
  assert.equal((await pin(false)).environments[0]!.older.length, 0)
  now++
  assert.equal((await fresh()).environments[0]!.older.length, 1)
  assert.equal((await pin(true)).environments[0]!.pinned.length, 1)
  assert.equal((await pin(false)).environments[0]!.older.length, 1)
  host.respond('workspace.list', list(row('active', false, {
    status: { state: 'active', unread: false, terminalCount: 1, lastActivityAt: now }
  })))
  const section = (await fresh()).environments[0]!
  assert.equal(section.older.length, 0)
  assert.equal(section.active[0]!.id, 'ws-1')
  assert.equal(lastButton('focus-1')?.visible, false)
})

test('old cached folds are corrected before the first inventory arrives', async () => {
  const recent = { ...psResult.worktrees[0], lastActivityAt: LAST }
  const { remote } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs('e-work', { worktrees: [recent] }) }))
  await start({ remote, now: () => LAST + THREE_DAYS })
  const cached = await fresh()
  assert.equal(cached.environments[1]!.older.length, 1)
  await worker!.deactivate()
  await start({ storage: { 'focus.snapshot': cached }, now: () => LAST + 1 })
  const section = (await worker!.request('focus.list', {})).environments[1]!
  assert.deepEqual(section.older, [])
  assert.equal(section.active[0]?.title, 'my-project')
})

test('quiet search covers rows beyond the preview without including hidden projects', async () => {
  const older = Array.from({ length: 30 }, (_, i) => row('inactive', false, { id: `old-${i}`, name: `A ${i}` }))
  const host = await start({
    now: () => LAST + THREE_DAYS,
    workspaces: list(...older, row('inactive', false, { name: 'Z Archived task' }),
      row('inactive', false, { id: 'secret', name: 'Z Archived secret', projectId: 'private' })),
    projects: [{ id: 'private', name: 'private', kind: 'git', hostId: 'local', path: '/private', hidden: true }]
  })
  assert.equal((await fresh()).environments[0]!.olderHidden, 1)
  const result = await worker!.request('focus.searchQuiet', { query: 'ARCHIVED api' })
  assert.deepEqual(result.items.map((i) => i.id), ['ws-1'])
  await worker!.request('focus.open', { id: 'ws-1' })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'ws-1' }])
})

test('open asks Orca to show the workspace', async () => {
  const host = await start()
  await fresh()
  assert.deepEqual(await worker!.request('focus.open', { id: 'ws-1' }), { opened: true })
  assert.deepEqual(host.callsOf('workspace.open').at(-1), { workspaceId: 'ws-1' })
})

test('concurrent clicks on a closed local checkout open one shell and a later click reuses it', async () => {
  const id = 'identity:wt2:local:test'
  const path = '/work/api/test'
  const calls: string[][] = []
  const terminal = { worktreeId: 'raw', handle: 'term_new', tabId: 'new', ptyId: 'pty', executionHostId: 'local', connected: true }
  let exists = false
  const host = await start({
    workspaces: list(row('inactive', false, { id, path, status: { state: 'inactive', terminalCount: 0, unread: false, lastActivityAt: LAST } })),
    settings: { orcaCli: '/bin/custom-orca', pairedEnvironments: false },
    terminalCli: async (cli, args) => {
      assert.equal(cli, '/bin/custom-orca')
      calls.push(args)
      if (args[1] === 'list') return { terminals: exists ? [terminal] : [], totalCount: Number(exists), truncated: false }
      if (args[1] === 'show') return { worktree: { id: 'raw', identity: { key: 'wt2:local:test' },
        hostId: 'local', path, isArchived: false, git: { path } } }
      exists = true
      return { terminal }
    }
  })
  host.respond('terminal.focus', { focused: true })
  await fresh()
  assert.deepEqual(calls, [])
  const click = () => worker!.request('focus.open', { id })
  assert.deepEqual(await Promise.all([click(), click()]), [{ opened: true }, { opened: true }])
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 'term_new' }])
  host.respond('terminal.focus', { focused: false })
  assert.deepEqual(await click(), { opened: false })
  const scope = ['--environment', 'local', '--worktree', id]
  assert.deepEqual(calls, [['terminal', 'list', ...scope], ['worktree', 'show', ...scope],
    ['terminal', 'create', ...scope], ['terminal', 'list', ...scope]])
  assert.deepEqual(host.callsOf('workspace.open'), [])
})

test('a local checkout with only a sleeping tab opens as a sidebar click does', async () => {
  const id = 'identity:wt2:local:test'
  const host = await start({
    workspaces: list(row('inactive', false, { id, path: '/work/api/test' })),
    settings: { pairedEnvironments: false },
    terminalCli: async (_, args) => {
      assert.equal(args[1], 'list')
      return { terminals: [{ worktreeId: 'raw', handle: 'term_old', tabId: 'old', leafId: 'leaf', ptyId: null, incarnationId: null,
        executionHostId: 'local', connected: false, orphaned: false }], totalCount: 1, truncated: false }
    }
  })
  await fresh()
  assert.deepEqual(await worker!.request('focus.open', { id }), { opened: true })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: id }])
  assert.deepEqual(host.callsOf('terminal.focus'), [])
})

test('a local headless worker shows as working and a click opens its chat, not a terminal', async () => {
  const id = `identity:${headlessPsRow.identity.key}`
  for (const shown of [true, false]) {
    const asked: [string, string][] = []
    const cli: string[][] = []
    const host = await start({
      workspaces: list(row('inactive', false, { id, status: { state: 'inactive', terminalCount: 0, unread: false, lastActivityAt: LAST } })),
      // Even a project hidden in the sidebar lists its running worker.
      projects: [{ id: 'p-api', name: 'api', kind: 'git', hostId: 'local', path: '/w', hidden: true }],
      activity: async () => ({ worktrees: [headlessPsRow] }),
      chat: async (env, session) => { asked.push([env, session]); return shown },
      terminalCli: async (_, args) => { cli.push(args); return { terminals: [], totalCount: 0, truncated: true } }
    })
    const item = (await fresh()).environments[0]!.active[0]!
    assert.equal(item.status, 'working')
    assert.equal(item.summary, 'Fix the login redirect')
    assert.deepEqual(await worker!.request('focus.open', { id }), { opened: shown })
    assert.deepEqual(asked, [['local', HEADLESS_SESSION]])
    // Shown: Orca brings the workspace forward with the chat selected. Gone: the terminal route as before.
    assert.deepEqual(host.callsOf('workspace.open'), shown ? [{ workspaceId: id }] : [])
    assert.equal(cli.length, shown ? 0 : 1)
    await worker!.deactivate()
    worker = undefined
  }
})

test('a paired headless worker goes through the chat route even when Orca lists the workspace itself', async () => {
  const sources = sourcesFromPs('e-work', { worktrees: [headlessPsRow] })
  const { remote, opened } = fakeRemote(async () => ({ envs: [workEnv], sources }))
  const native = row('inactive', false, { hostId: 'runtime:e-work', id: 'runtime:e-work|' + sources[0]!.worktreeId })
  const host = await start({ remote, workspaces: list(native) })
  const item = (await fresh()).environments[1]!.active[0]!
  assert.equal(item.status, 'working')
  assert.deepEqual(await worker!.request('focus.open', { id: item.id }), { opened: true })
  assert.deepEqual(opened, [item.id])
  assert.deepEqual(host.callsOf('workspace.open'), [])
})

test('quiet workspaces of a project hidden in the sidebar are left out', async () => {
  await start({
    workspaces: list(row('inactive', false), row('inactive', false, { id: 'ws-2', projectId: 'p-secret', project: 'secret' })),
    projects: [{ id: 'p-secret', name: 'secret', kind: 'git', hostId: 'local', path: '/s', hidden: true }]
  })
  const snap = await fresh()
  assert.deepEqual(snap.environments[0]!.active.map((i) => i.id), ['ws-1'])
  assert.deepEqual(quietOf(snap.environments[0]), [])
})

test('a live bot surfaces without a star and a pin does not double count it', async () => {
  const host = await start({ workspaces: list(row('inactive', false), bot('b1', '비서', 'working'), bot('b2', '감사봇')) })
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) => workspaceId === 'b1' ? agents : { agents: [] })
  let snap = await fresh()
  assert.deepEqual(snap.bots.pinned, [])
  assert.deepEqual(snap.bots.active?.map((b) => b.title), ['비서'])
  assert.deepEqual(snap.bots.folded.map((b) => b.title), ['감사봇'])
  assert.deepEqual(snap.counts, { working: 1, input: 0, done: 0, seen: 0 })

  snap = await worker!.request('focus.pin', { id: 'b1', pinned: true })
  assert.deepEqual(snap.bots.pinned.map((b) => b.title), ['비서'])
  assert.deepEqual(snap.bots.active, [])
  assert.deepEqual(snap.bots.folded.map((b) => b.title), ['감사봇'])
  assert.equal(snap.counts.working, 1)
  assert.deepEqual(host.data().storage['focus.pins'], ['b1'])

  snap = await worker!.request('focus.pin', { id: 'b1', pinned: false })
  assert.deepEqual(snap.bots.pinned, [])
  assert.deepEqual(host.data().storage['focus.pins'], [])
})

test('a shell-free chat moves from working through waiting to a retained result in the desktop batch', async () => {
  let state = 'working'
  const id = 'folder:chat'
  const host = await start({
    settings: { notifyOnInput: true },
    workspaces: list(bot(id, 'Chat'), row('inactive', false, { id: 'identity:project' })),
    activity: async () => ({ worktrees: [
      { ...psResult.worktrees[3], worktreeId: id, unread: false, agents: [
        { address: 'orca_session_id:chat', state, conversationName: 'Daily recap', stateStartedAt: LAST }
      ] },
      { ...psResult.worktrees[2], identity: { key: 'project' }, bot: 'Editor' }
    ] })
  })
  let snap = await fresh()
  assert.equal(snap.bots.active?.[0]?.summary, 'Daily recap')
  assert.equal(snap.environments[0]?.active[0]?.botName, 'Editor')
  assert.equal(snap.counts.working, 2)
  state = 'waiting'
  assert.equal((await fresh()).counts.input, 1)
  assert.equal((await fresh()).counts.input, 1)
  assert.equal(host.callsOf('notifications.show').length, 1)
  state = 'done'
  assert.equal((await fresh()).bots.active?.[0]?.status, 'done')
  await worker!.request('focus.open', { id })
  snap = await fresh()
  assert.equal(snap.bots.active?.[0]?.status, 'seen')
  const folded = await worker!.request('focus.dismissSeen', { id, seenAt: snap.bots.active![0]!.seenAt! })
  assert.equal(folded.bots.folded[0]?.status, 'idle')
  assert.equal(host.callsOf('agents.list').length, 0)
})

test('the worker resolves close targets from local and paired rows and leaves bots untouched', async () => {
  const remoteRow = psResult.worktrees[2]!
  const { remote } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs(workEnv.id, psResult) }))
  const calls: string[][] = []
  await start({
    remote, workspaces: list(bot('folder:chat', 'Chat'), row('working', false, { id: 'identity:local-project' })),
    activity: async () => ({ worktrees: [{ ...remoteRow, worktreeId: 'local-raw', identity: { key: 'local-project' } }] }),
    terminalCli: async (_, args) => {
      calls.push(args)
      const local = args[3] === 'local'
      if (args[1] === 'close') return { close: { handle: args[5], ptyKilled: true } }
      return { truncated: false, totalCount: 1, terminals: [{
        handle: local ? 'term_home' : 'term_office', worktreeId: local ? 'local-raw' : remoteRow.worktreeId,
        ptyId: 'pty', incarnationId: 'inc', tabId: 'tab', leafId: 'pane', connected: true, orphaned: false, executionHostId: 'local'
      }] }
    }
  })
  const snap = await fresh()
  assert.ok(snap.environments[0]!.active[0]!.canClose)
  assert.ok(snap.environments[1]!.active[0]!.canClose)
  assert.deepEqual(await worker!.request('focus.reviewClose', { id: 'folder:chat' }), { blocked: 'target' })
  const home = await worker!.request('focus.reviewClose', { id: 'identity:local-project' })
  assert.ok('token' in home)
  await worker!.request('focus.cancelClose', { token: home.token })
  assert.equal(calls[0]![3], 'local')
  const id = snap.environments[1]!.active[0]!.id
  const work = await worker!.request('focus.reviewClose', { id })
  assert.ok('token' in work)
  const final = await worker!.request('focus.confirmClose', { token: work.token, action: 'stop' })
  assert.ok('token' in final)
  assert.equal(calls.length, 2)
  assert.deepEqual(await worker!.request('focus.executeClose', final), { closed: 1, total: 1, uncertain: false })
  assert.deepEqual(calls.at(-1), ['terminal', 'close', '--environment', 'e-work', '--terminal', 'term_office'])
})

test('a partial batch uses the normal host lookup only for missing workspace ids', async () => {
  const host = await start({
    workspaces: list(row('working', false), row('inactive', false, { id: 'identity:project' })),
    activity: async () => ({ worktrees: [{ ...psResult.worktrees[0], identity: { key: 'project' } }] })
  })
  assert.equal((await fresh()).counts.working, 1)
  assert.ok(host.callsOf('workspace.list').some((args) => (args as { includeStatus: boolean }).includeStatus))
  assert.deepEqual(host.callsOf('agents.list'), [{ workspaceId: 'ws-1' }])
})

test('a cold list can open a local completion before the paired read finishes', async () => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => { release = resolve })
  const { remote } = fakeRemote(async () => {
    await pending
    return { envs: [workEnv], sources: sourcesFromPs(workEnv.id, psResult) }
  })
  const host = await start({ remote, workspaces: list(row('done', true)) })
  host.respond('agents.list', { agents: [] })
  const timeout = setTimeout(release, 2000)
  try {
    const local = await worker!.request('focus.list', {})
    assert.equal(local.loadingPaired, true)
    assert.equal(local.environments.length, 1)
    assert.ok(local.environments[0]?.active[0]?.completion)
    await worker!.request('focus.open', { id: 'ws-1' })
  } finally {
    clearTimeout(timeout)
    release()
  }
  const full = await fresh()
  assert.equal(full.loadingPaired, undefined)
  assert.equal(full.environments.length, 2)
  assert.equal(full.environments[0]?.active[0]?.status, 'seen')
})

test('identical names have distinct path labels and retain their own navigation targets', async () => {
  const source = psResult.worktrees[0]!
  const sources = sourcesFromPs(workEnv.id, { worktrees: [
    { ...source, status: 'working', sidebarStatus: 'working' },
    { ...source, worktreeId: 'front', address: { worktree: 'front' }, path: 'D:\\Documents\\Front\\my-project' }
  ] })
  const { remote, opened } = fakeRemote(async () => ({ envs: [workEnv], sources }))
  await start({ remote, workspaces: list(), now: afterSample })
  const section = (await fresh()).environments.find((s) => s.id === workEnv.id)!
  assert.equal(section.active[0]?.location, 'Project/my-project')
  assert.equal(section.older[0]?.location, 'Front/my-project')
  await worker!.request('focus.open', { id: section.older[0]!.id })
  assert.deepEqual(opened, ['e-work front'])
})

test('paired environments get their own named sections', async () => {
  const { remote } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs('e-work', psResult) }))
  const host = await start({ remote, now: afterSample, settings: { environments: 'local = 🏠 집\norca-Work = 🏢 회사' } })
  const snap = await fresh()
  assert.deepEqual(snap.environments.map((s) => [s.name, s.here]), [['🏠 집', true], ['🏢 회사', false]])
  const work = snap.environments[1]!
  assert.deepEqual(work.active.map((i) => [i.title, i.status, i.summary]), [['server-task · srv2-ocr-upgrade', 'working', 'Upgrade the OCR model']])
  assert.deepEqual(quietOf(work).map((i) => i.title).sort(), ['my-project', 'pixel-game · main'])
  assert.deepEqual(snap.bots.folded.map((b) => b.title), ['👑 Lead bot'])
  assert.equal(snap.counts.working, 2)

  assert.equal(work.active[0]!.id, remoteId('e-work', 'identity:wt2:local:5e21'))
  assert.equal(host.callsOf('workspace.open').length, 0)
})

test('only an expanded paired host with stale data needs a read, even after repeated opens', async () => {
  let now = Date.now()
  const reads: string[] = []
  const { remote } = fakeRemote(async () => ({ envs: [workEnv, { ...workEnv, id: 'e-lap' }], sources: [] }))
  remote.readActivity = async (id) => { reads.push(id); return { worktrees: [] } }
  await start({ remote, workspaces: list(), now: () => now })
  await fresh()
  await worker!.request('focus.refreshHost', { id: workEnv.id })
  assert.deepEqual(reads, [])
  now += 16_000
  await worker!.request('focus.list', { progressive: true, expanded: { 'e-work': false, 'e-lap': false } })
  await worker!.request('focus.refreshHost', { id: 'unknown' })
  assert.deepEqual(reads, [])
  await worker!.request('focus.list', { progressive: true, expanded: { 'e-work': true, 'e-lap': false } })
  await worker!.request('focus.refreshHost', { id: workEnv.id })
  assert.deepEqual(reads, [workEnv.id])
})

test('opening a paired host replaces a seen dot with fresh work before the next full inventory', async () => {
  let now = Date.now()
  async function recheck() {
    now += 16_000
    await worker!.request('focus.refreshHost', { id: workEnv.id })
  }
  const id = remoteId(workEnv.id, 'identity:checkout')
  const end = Date.now() - 2000
  const checkout = {
    ...psResult.worktrees[0], identity: { key: 'checkout' }, address: { worktree: 'identity:checkout' },
    unread: true, sidebarStatus: 'done', agents: [{ state: 'done', updatedAt: end, agentType: 'codex' }]
  }
  const { remote } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs(workEnv.id, { worktrees: [checkout] }) }))
  const working = { ...checkout, agents: [{ ...checkout.agents[0], programStatus: { state: 'working', observedAt: end + 1000 } }] }
  let result: unknown = { worktrees: [{ ...working, worktreeId: 'other' }] }
  remote.readActivity = async (env) => {
    assert.equal(env, workEnv.id)
    return result
  }
  await start({ remote, workspaces: list(), storage: { 'focus.pins': [id] }, now: () => now })
  const paired = async () => (await worker!.request('focus.list', {})).environments.find((s) => s.id === workEnv.id)!.pinned[0]!
  await fresh()
  assert.equal((await paired()).status, 'done')
  await worker!.request('focus.open', { id })
  await fresh()
  assert.equal((await paired()).status, 'seen')
  await recheck()
  assert.equal((await paired()).status, 'seen')
  result = { worktrees: [working] }
  await recheck()
  assert.equal((await paired()).status, 'working')
  assert.equal((await paired()).seenAt, undefined)
  result = { worktrees: [] }
  await recheck()
  assert.equal((await paired()).status, 'working')
  result = { worktrees: [checkout] }
  await recheck()
  assert.equal((await paired()).status, 'done')
})

test('overlapping host reads coalesce and a newer full refresh wins over a slow read', async () => {
  let now = Date.now()
  const { remote } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs(workEnv.id, psResult) }))
  let calls = 0
  let resume!: () => void
  let ready!: () => void
  const started = new Promise<void>((resolve) => { ready = resolve })
  remote.readActivity = async () => {
    calls++
    ready()
    await new Promise<void>((resolve) => { resume = resolve })
    return { worktrees: [{ ...psResult.worktrees[2], identity: { key: 'wt2:local:5e21' }, agents: [],
      status: 'active', sidebarStatus: 'done' }] }
  }
  await start({ remote, workspaces: list(), now: () => now })
  await fresh()
  now += 16_000
  const old = worker!.request('focus.refreshHost', { id: workEnv.id })
  await started
  await worker!.request('focus.refreshHost', { id: workEnv.id })
  await fresh()
  resume()
  await old
  assert.equal(calls, 1)
  assert.equal((await worker!.request('focus.list', {})).counts.working, 1)
})

test('a paired worktree reveals the current terminal on this desktop without activating the remote host', async () => {
  const cli: string[][] = []
  const targets: unknown[] = []
  const remote = createCliRemote('orca', async (_bin, args) => {
    cli.push(args)
    if (args[0] === 'environment') return { environments: [{ id: 'e-work', name: 'orca-Work' }] }
    if (args[0] === 'worktree' && args[1] === 'ps') return psResult
    return { terminals: [{ worktreeId: psResult.worktrees[2]!.worktreeId, tabId: 'tab', leafId: 'pane',
      handle: 'term_1', connected: true, ptyId: 'pty', executionHostId: 'local' }] }
  }, async (target) => {
    targets.push(target)
    return true
  })
  const host = await start({ remote })
  const work = (await fresh()).environments[1]!.active[0]!
  assert.equal(work.id, remoteId('e-work', 'identity:wt2:local:5e21'))
  assert.deepEqual(await worker!.request('focus.open', { id: work.id }), { opened: true })
  assert.deepEqual(cli.filter((args) => args.includes('--worktree') || args.includes('activate')), [
    ['terminal', 'list', '--environment', 'e-work', '--worktree', 'identity:wt2:local:5e21']
  ])
  assert.deepEqual(targets, [{
    worktreeId: psResult.worktrees[2]!.worktreeId, executionHostId: 'runtime:e-work', tabId: 'tab', leafId: 'pane'
  }])
  assert.equal((await fresh()).focused, work.id)
  assert.equal(host.callsOf('workspace.open').length, 0)
})

// Shape observed on Orca 1.4.308 after a desktop restart: the agent's PTY lives on with no tab.
test('a paired worktree whose only terminal lost its tab reveals that PTY instead of failing', async () => {
  const worktreeId = psResult.worktrees[2]!.worktreeId
  const detached = (extra: object) => ({ worktreeId, handle: 'term_1', connected: true, orphaned: true, ptyId: 'pty-1',
    incarnationId: 'inc-1', tabId: 'pty:pty-1', leafId: 'pty:pty-1', executionHostId: 'local', ...extra })
  for (const [terminal, revealed] of [
    [detached({}), true],
    [detached({ tabId: 'tab', leafId: 'pane' }), false],
    [detached({ incarnationId: null }), false],
    [detached({ connected: false }), false]
  ] as const) {
    const cli: string[][] = []
    const targets: unknown[] = []
    const remote = createCliRemote('orca', async (_bin, args) => {
      cli.push(args)
      if (args[0] === 'environment') return { environments: [{ id: 'e-work', name: 'orca-Work' }] }
      if (args[0] === 'worktree' && args[1] === 'ps') return psResult
      return { terminals: [terminal], totalCount: 1, truncated: false }
    }, async (target) => {
      targets.push(target)
      return true
    })
    await start({ remote })
    const work = (await fresh()).environments[1]!.active[0]!
    assert.deepEqual(await worker!.request('focus.open', { id: work.id }), { opened: revealed })
    assert.deepEqual(targets, revealed
      ? [{ worktreeId, executionHostId: 'runtime:e-work', tabId: 'pty:pty-1', leafId: 'pty:pty-1' }]
      : [])
    assert.equal(cli.some((args) => args[1] === 'create'), false)
    await worker!.deactivate()
    worker = undefined
  }
})

test('a listed host-qualified workspace opens through Orca even with a matching id on another server', async () => {
  const sources = sourcesFromPs('e-work', psResult)
  const { remote, opened } = fakeRemote(async () => ({ envs: [workEnv], sources }))
  const native = (hostId: string) => row('working', false, { hostId, id: hostId + '|' + sources[2]!.worktreeId })
  const host = await start({ remote, workspaces: list(native('runtime:other'), native('runtime:e-work')) })
  await fresh()
  assert.deepEqual(await worker!.request('focus.open', { id: sources[2]!.ws.id }), { opened: true })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: native('runtime:e-work').id }])
  assert.deepEqual(opened, [])
})

test('a slow paired lookup cannot undo a newer local selection', async () => {
  let resume!: () => void
  let started!: () => void
  const waiting = new Promise<void>((resolve) => { started = resolve })
  const remote = createCliRemote('orca', async (_bin, args) => {
    if (args[0] === 'environment') return { environments: [workEnv] }
    if (args[0] === 'worktree') return psResult
    if (!args.includes('--worktree')) return { terminals: [] }
    started()
    await new Promise<void>((resolve) => { resume = resolve })
    return { terminals: [] }
  }, async () => { throw new Error('stale reveal') })
  const host = await start({ remote })
  const work = (await fresh()).environments[1]!.active[0]!
  const first = worker!.request('focus.open', { id: work.id })
  await waiting
  await worker!.request('focus.open', { id: 'ws-1' })
  resume()
  assert.deepEqual(await first, { opened: false })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'ws-1' }])
})

test('work that stops in a paired environment shows as done, and stays so while that environment is unreachable', async () => {
  let step: 'working' | 'stopped' | 'down' = 'working'
  const rows = () => {
    const sources = sourcesFromPs('e-work', psResult)
    if (step === 'stopped') for (const s of sources) Object.assign(s, { agents: [], ws: { ...s.ws, status: { ...s.ws.status!, state: 'inactive', unread: false } } })
    return sources
  }
  const { remote } = fakeRemote(async () => {
    if (step === 'down') throw new Error('runtime unavailable')
    return { envs: [workEnv], sources: rows() }
  })
  await start({ remote, now: afterSample })
  const id = remoteId('e-work', 'identity:wt2:local:5e21')
  assert.deepEqual((await fresh()).environments[1]!.active.map((i) => [i.id, i.status]), [[id, 'working']])
  step = 'stopped'
  assert.deepEqual((await fresh()).environments[1]!.active.map((i) => [i.id, i.status]), [[id, 'done']])
  step = 'down'
  await fresh()
  step = 'stopped'
  assert.deepEqual((await fresh()).environments[1]!.active.map((i) => [i.id, i.status]), [[id, 'done']])

  const open = remote.open
  remote.open = async () => false
  assert.deepEqual(await worker!.request('focus.open', { id }), { opened: false })
  assert.equal((await fresh()).counts.done, 1)
  remote.open = open
  assert.deepEqual(await worker!.request('focus.open', { id }), { opened: true })
  const kept = (await fresh()).environments[1]!.active[0]!
  assert.equal(kept.status, 'seen')
  step = 'down'
  await fresh()
  step = 'stopped'
  assert.equal((await fresh()).environments[1]!.active[0]!.seenAt, kept.seenAt)
  assert.deepEqual((await worker!.request('focus.dismissSeen', { id, seenAt: kept.seenAt! })).environments[1]!.active, [])
})

test('an environment that stops answering keeps its section and says why', async () => {
  let fail = false
  const { remote } = fakeRemote(async () => {
    if (fail) throw new Error('runtime unavailable')
    return { envs: [workEnv], sources: sourcesFromPs('e-work', psResult) }
  })
  await start({ remote })
  assert.equal((await fresh()).environments[1]?.error, null)
  fail = true
  const section = (await fresh()).environments[1]!
  assert.equal(section.error, 'runtime unavailable')
  assert.deepEqual([section.active, quietOf(section)], [[], []])
  assert.ok(worker!.logs.some((line) => line.includes('runtime unavailable')))
})

test('with paired environments turned off, only this machine is read', async () => {
  let reads = 0
  const { remote } = fakeRemote(async () => {
    reads += 1
    return { envs: [workEnv], sources: [] }
  })
  await start({ remote, settings: { pairedEnvironments: false } })
  const snap = await fresh()
  assert.equal(reads, 0)
  assert.deepEqual(snap.environments.map((s) => s.id), ['local'])
})

test('the Orca CLI path setting is passed to the paired read, empty when unset', async () => {
  const seen: (string | undefined)[] = []
  const { remote } = fakeRemote(async (cli) => {
    seen.push(cli)
    return { envs: [workEnv], sources: [] }
  })
  await start({ remote, settings: { orcaCli: ' C:\\Orca\\resources\\bin\\orca.exe ' } })
  await fresh()
  assert.equal(seen.at(-1), 'C:\\Orca\\resources\\bin\\orca.exe')
})

test('without an Orca CLI path setting the paired read gets an empty one', async () => {
  const seen: (string | undefined)[] = []
  const { remote } = fakeRemote(async (cli) => {
    seen.push(cli)
    return { envs: [workEnv], sources: [] }
  })
  await start({ remote })
  await fresh()
  assert.equal(seen.at(-1), '')
})

test('the status bar shows one total and only redraws on a visible change', async () => {
  const host = await start()
  await focus('elsewhere')
  await fresh()
  const bars = () => host.callsOf('statusBar.update') as unknown as { text: string; tone: string }[]
  assert.equal(bars().at(-1)?.text, 'Focus 1')
  assert.equal(bars().at(-1)?.tone, 'neutral')
  const drawn = bars().length
  await fresh()
  await fresh()
  assert.equal(bars().length, drawn)
  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('done', true)))
  await fresh()
  assert.equal(bars().at(-1)?.text, 'Focus 1')
  assert.equal(bars().at(-1)?.tone, 'success')
  host.respond('workspace.list', list(row('inactive', false)))
  await fresh()
  assert.equal(bars().at(-1)?.text, 'Focus 1')
})

test('the status bar button runs focus.show, which shows the panel through the CLI with the CLI path setting', async () => {
  const { remote, shown } = fakeRemote(async () => ({ envs: [], sources: [] }))
  await start({ remote, settings: { orcaCli: 'C:\\Orca\\resources\\bin\\orca.exe' } })
  assert.equal(await worker!.command('focus.show'), 'Focus')
  assert.deepEqual(shown, ['C:\\Orca\\resources\\bin\\orca.exe'])
})

test('the compact bar shows priority in color and keeps the breakdown on hover', () => {
  assert.deepEqual(statusBarText({ working: 3, done: 1, input: 2, seen: 9 }),
    { text: 'Focus 6', tone: 'warning', tooltip: '입력 필요 2 · 완료 1 · 작업 중 3' })
  assert.deepEqual(statusBarText({ working: 3, done: 1, input: 0, seen: 0 }),
    { text: 'Focus 4', tone: 'success', tooltip: '완료 1 · 작업 중 3' })
  assert.deepEqual(statusBarText({ working: 0, done: 0, input: 0, seen: 9 }),
    { text: 'Focus', tone: 'neutral', tooltip: '확인할 것 없음' })
})

test('the default shows one button even with long titles, and keeps jump commands usable', async () => {
  const many = Array.from({ length: 15 }, (_, n) => row('working', false, { id: `w${n}`, name: '긴 이름'.repeat(50) }))
  const host = await start({ workspaces: list(...many) })
  await fresh()
  assert.equal(lastButton('focus')?.text, 'Focus 15')
  assert.equal(lastButton('focus')?.tooltip, '작업 중 15')
  for (const n of [1, 2, 3]) {
    assert.equal(lastButton(`focus-${n}`)?.visible, false)
    await worker!.command(`focus.go${n}`)
  }
  assert.equal(host.callsOf('workspace.open').length, 3)
})

test('a workspace whose terminal was closed is not left working', async () => {
  const closed = row('working', false, { status: { state: 'working', unread: false, terminalCount: 0, lastActivityAt: LAST } })
  await start({ workspaces: list(closed) })
  await focus('elsewhere')
  const snap = await fresh()
  assert.equal(snap.counts.working, 0)
  assert.deepEqual(statusOfRow(snap), ['idle'])
})

test('an agent left with exit does not keep its workspace working, but an unreadable agent list does not decide', async () => {
  const host = await start()
  await focus('elsewhere')
  assert.equal((await fresh()).counts.working, 1)
  // Orca still says working, its agent list is empty: the agent is gone.
  host.respond('agents.list', { agents: [] })
  assert.equal((await fresh()).counts.working, 0)
})

test('a finished mark goes when the workspace has no terminal left', async () => {
  const host = await start()
  await focus('elsewhere')
  host.respond('agents.list', agents)
  assert.equal((await fresh()).counts.working, 1)
  // The agent stops: finished, until opened.
  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('inactive', false)))
  assert.equal((await fresh()).counts.done, 1)
  // Its terminal is closed.
  host.respond('workspace.list', list(row('inactive', false, { status: { state: 'inactive', unread: false, terminalCount: 0, lastActivityAt: LAST } })))
  const snap = await fresh()
  assert.equal(snap.counts.done, 0)
  assert.deepEqual(statusOfRow(snap), ['idle'])
})

test('two agents working in one workspace are two jobs, each listed', async () => {
  const two = {
    agents: [
      { terminalId: 't1', title: 'claude', agent: 'claude', state: 'working', stateStartedAt: 900, task: { title: 'Fix the login bug' } },
      { terminalId: 't2', title: 'codex', agent: 'codex', state: 'working', stateStartedAt: 800, task: { title: 'Write the tests' } }
    ]
  }
  const host = await start()
  await focus('elsewhere')
  host.respond('agents.list', two)
  const snap = await fresh()
  const item = snap.environments[0]!.active[0]!
  assert.equal(snap.counts.working, 1)
  assert.deepEqual(item.jobs.map((j) => j.summary), ['Fix the login bug', 'Write the tests'])
  const tooltip = (host.callsOf('statusBar.update').at(-1) as unknown as { tooltip: string }).tooltip
  assert.equal(tooltip, '작업 중 1')
})

test('status bar buttons go straight to the most urgent workspaces, and hide when there are none', async () => {
  const host = await start({ settings: { statusBarShortcuts: 3 } })
  await focus('elsewhere')
  await fresh()
  assert.equal(lastButton('focus-1')?.text, '● Fix login')
  assert.equal(lastButton('focus-1')?.visible, true)
  assert.equal(lastButton('focus-2')?.visible, false)

  await worker!.command('focus.go1')
  assert.deepEqual(host.callsOf('workspace.open').at(-1), { workspaceId: 'ws-1' })
  assert.equal(await worker!.command('focus.go2'), 'nothing to go to')

  host.respond('agents.list', { agents: [] })
  host.respond('workspace.list', list(row('inactive', false)))
  await fresh()
  assert.equal(lastButton('focus-1')?.text, '✓ Fix login')
  await focus('ws-1')
  await fresh()
  assert.equal(lastButton('focus-1')?.visible, false)
})

test('an urgent paired worktree gets the first shortcut and opens on this desktop', async () => {
  const sources = sourcesFromPs('e-work', psResult)
  const urgent = sources.find((s) => s.ws.status?.state === 'working')!
  urgent.ws.status!.state = 'permission'
  const { remote, opened } = fakeRemote(async () => ({ envs: [workEnv], sources }))
  const host = await start({ remote, settings: { statusBarShortcuts: 1, environments: 'local = Home' } })
  await fresh()
  assert.equal(lastButton('focus')?.text, 'Focus 2')
  assert.equal(lastButton('focus')?.tooltip, '입력 필요 1 · 작업 중 1')
  assert.match(lastButton('focus-1')!.tooltip!, /^orca-Work · server-task/)
  assert.equal(lastButton('focus-2')?.visible, false)
  await worker!.command('focus.go1')
  assert.deepEqual(opened, [urgent.ws.id])
  assert.deepEqual(host.callsOf('workspace.open'), [])

  delete remote.open
  host.respond('workspace.list', list())
  await fresh()
  assert.equal(lastButton('focus')?.text, 'Focus 1')
  assert.equal(lastButton('focus-1')?.visible, false)
  assert.equal(await worker!.command('focus.go1'), 'nothing to go to')
})

test('changing the shortcut limit only changes visible buttons', async () => {
  const workspaces = list(...['a', 'b', 'c', 'd'].map((id) => row('working', false, { id, name: id })))
  const host = await start({ workspaces })
  await fresh()
  const posts = worker!.posts.length
  assert.equal(lastButton('focus-3')?.visible, false)
  for (const limit of [2, 0, 1, 3]) {
    host.respond('settings.get', { settings: { statusBarShortcuts: limit } })
    await fresh()
    assert.equal(worker!.posts.length, posts)
    assert.equal(lastButton('focus')?.text, 'Focus 4')
    for (const n of [1, 2, 3]) {
      assert.equal(lastButton(`focus-${n}`)?.visible, n <= limit)
    }
  }
  assert.deepEqual(host.callsOf('workspace.open'), [])
  await worker!.command('focus.go3')
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'c' }])
})

test('a restart restores buttons and their commands even if the saved panel needs no change', async () => {
  const settings = { statusBarShortcuts: 1 }
  const host = await start({ settings })
  await fresh()
  const storage = host.data().storage
  await worker!.deactivate()
  const again = await start({ storage, settings })
  await fresh()
  assert.equal(worker!.posts.length, 0)
  assert.equal(lastButton('focus')?.text, 'Focus 1')
  assert.equal(lastButton('focus-1')?.text, '● Fix login')
  assert.equal(lastButton('focus-2')?.visible, false)
  await worker!.command('focus.go1')
  assert.deepEqual(again.callsOf('workspace.open'), [{ workspaceId: 'ws-1' }])
})

test('a failed button update disables its command and retries only that slot on an unchanged refresh', async () => {
  const host = await start({ settings: { statusBarShortcuts: 1 } })
  host.respond('statusBar.update', ({ id }: { id: string }) => {
    if (id === 'focus-1') throw new Error('temporarily unavailable')
    return { ok: true }
  })
  await fresh()
  assert.equal(await worker!.command('focus.go1'), 'nothing to go to')
  const before = host.callsOf('statusBar.update').length
  host.respond('statusBar.update', { ok: true })
  await fresh()
  assert.deepEqual(host.callsOf('statusBar.update').slice(before), [lastButton('focus-1')])
  await worker!.command('focus.go1')
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'ws-1' }])
})

test('a replacement with the same display text still changes the shortcut destination', async () => {
  const host = await start()
  await fresh()
  const before = host.callsOf('statusBar.update').length
  host.respond('workspace.list', list(row('working', false, { id: 'ws-2' })))
  await fresh()
  assert.equal(host.callsOf('statusBar.update').length, before)
  await worker!.command('focus.go1')
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'ws-2' }])
})

test('cached remote rows use the correct environment before the first live refresh', async () => {
  const { remote, opened } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs('e-work', psResult) }))
  const host = await start({ remote })
  const snap = await fresh()
  const storage = host.data().storage
  await worker!.deactivate()
  const again = await start({ remote, storage })
  const id = snap.environments[1]!.active[0]!.id
  const folder = snap.bots.folded[0]!.id
  assert.deepEqual(await worker!.request('focus.open', { id }), { opened: true })
  assert.deepEqual(opened, [id])
  assert.deepEqual(await worker!.request('focus.open', { id: folder }), { opened: true })
  assert.deepEqual(again.callsOf('workspace.open'), [{ workspaceId: folder.slice('e-work '.length) }])
})

test('the last snapshot is kept in plugin storage', async () => {
  const host = await start()
  await focus('elsewhere')
  await fresh()
  const stored = host.data().storage['focus.snapshot'] as { environments: unknown[] } | undefined
  assert.ok(stored && Array.isArray(stored.environments))
})

test('a folder workspace of a paired server (a bot home) opens with workspace.open and its own folder id', async () => {
  const { remote } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs('e-work', psResult) }))
  const host = await start({ remote })
  const snap = await fresh()
  const folder = snap.bots.folded[0]!
  assert.ok(folder.id.startsWith('e-work folder:'))
  assert.deepEqual(await worker!.request('focus.open', { id: folder.id }), { opened: true })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: folder.id.slice('e-work '.length) }])
  // Git worktrees of the same server take the desktop route.
  const work = snap.environments[1]!.active[0]!
  assert.deepEqual(await worker!.request('focus.open', { id: work.id }), { opened: true })
  assert.equal(host.callsOf('workspace.open').length, 1)
})

test('a bot of a paired server gets a status bar button, which opens its folder', async () => {
  const { remote } = fakeRemote(async () => ({ envs: [workEnv], sources: sourcesFromPs('e-work', psResult) }))
  const host = await start({ remote, settings: { statusBarShortcuts: 3 } })
  await focus('elsewhere')
  const bot = (await fresh()).bots.folded[0]!
  await worker!.request('focus.pin', { id: bot.id, pinned: true })
  await fresh()
  const updates = host.callsOf('statusBar.update') as unknown as { id: string; text?: string; visible?: boolean }[]
  const n = ['focus-1', 'focus-2', 'focus-3'].findIndex((id) => updates.filter((u) => u.id === id).at(-1)?.text?.includes('Lead bot'))
  assert.notEqual(n, -1)
  await worker!.command(`focus.go${n + 1}`)
  assert.deepEqual(host.callsOf('workspace.open').at(-1), { workspaceId: bot.id.slice('e-work '.length) })
})
