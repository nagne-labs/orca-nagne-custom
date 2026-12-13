import { assert, test } from 'orca/testing'
import { closeReply, closeTarget, createCloser, type CloseTarget } from './close'
import { sourcesFromPs } from './remote'

const target: CloseTarget = {
  id: 'office identity:api', env: 'office', machine: 'Work', title: 'api', path: '/work/api',
  selector: 'identity:api', worktreeId: 'raw', cli: '/orca'
}
const pane = (handle: string) => ({
  handle, ptyId: handle as string | null, incarnationId: 'inc' as string | null, worktreeId: 'raw', tabId: 'tab', leafId: handle,
  executionHostId: 'local', connected: true, orphaned: false, title: 'build'
})

test('a main checkout and any main branch can only stop terminals, even on a paired machine', () => {
  for (const [primary, branch] of [[true, 'feature'], [false, 'refs/heads/main'], [false, 'MAIN'], [undefined, 'feature']] as const) {
    const [source] = sourcesFromPs('office', { worktrees: [{ workspaceKind: 'git', worktreeId: 'raw',
      address: { worktree: 'identity:api' }, path: '/work/api', branch, isMainWorktree: primary, liveTerminalCount: 1 }] })
    const active = closeTarget(source!, 'Work', 'api', '')
    assert.ok(active)
    assert.equal(active.checkoutBranch, undefined)
    source!.ws.status!.terminalCount = 0
    assert.equal(closeTarget(source!, 'Work', 'api', ''), null)
  }
})

function checkoutHost() {
  const host = {
    worktree: { id: 'raw', identity: { key: 'api' }, instanceId: 'instance', hostId: 'local', path: target.path,
      branch: 'refs/heads/topic', head: 'commit', isArchived: false, isMainWorktree: false,
      git: { isMainWorktree: false, branch: 'refs/heads/topic', path: target.path } },
    runtime: { runtimeId: 'machine', capabilities: ['worktree.remove-branch-policy.v1'] },
    rows: [] as ReturnType<typeof pane>[], removals: [] as string[][], removed: true, error: '', removing: false
  }
  const closer = createCloser(() => ({ ...target, checkoutBranch: 'topic' }), () => 100, async (_, args) => {
    if (args[0] === 'status') return { runtime: host.runtime }
    if (args[1] === 'show') return { worktree: host.worktree }
    if (args[1] === 'list') return { terminals: host.rows, totalCount: host.rows.length, truncated: false }
    host.removals.push(args)
    if (host.error) throw new Error(host.error)
    return { removed: host.removed, removing: host.removing, branchDeleted: false }
  })
  return { host, closer }
}

test('a missing project root stops review, while a live root permits stale checkout cleanup', async () => {
  const root = { id: 'repo::D:/old/app', repoId: 'repo', path: 'D:/old/app', hostId: 'local',
    identity: { key: 'root' }, isMainWorktree: true, git: { path: 'D:/old/app', isMainWorktree: true } }
  const worktree = { ...checkoutHost().host.worktree, repoId: 'repo', branch: '', head: '',
    git: { path: target.path, branch: '', head: '', isMainWorktree: false } }
  let absent = true
  const calls: string[][] = []
  const closer = createCloser(() => ({ ...target, checkoutBranch: '' }), () => 0, async (_, args) => {
    calls.push(args)
    if (args[0] === 'terminal') return { terminals: [], totalCount: 0, truncated: false }
    if (args[0] === 'status') return { runtime: checkoutHost().host.runtime }
    if (args[1] === 'show') return { worktree }
    assert.deepEqual(args, ['worktree', 'list', '--environment', 'office', '--repo', 'id:repo', '--limit', '500'])
    return { worktrees: [root, worktree], truncated: false, totalCount: 2 }
  }, async (env, selector, path) => {
    assert.deepEqual([env, selector, path], ['office', 'identity:root', root.path])
    return absent
  })
  const blocked = { blocked: 'missingProject', projectPath: root.path }
  assert.deepEqual(await closeReply(() => closer.review(target.id)), blocked)
  absent = false
  const review = await closer.review(target.id)
  assert.equal(review.checkoutBranch, '')
  const final = closer.confirm(review.token, 'remove')
  absent = true
  assert.deepEqual(await closeReply(() => closer.execute(final.token)), blocked)
  assert.equal(calls.some((args) => args[1] === 'rm' || args[1] === 'setup-delete'), false)
})

test('an idle linked worktree needs both confirmations and uses only non-forced removal', async () => {
  const { host, closer } = checkoutHost()
  const review = await closer.review(target.id)
  assert.equal(review.count, 0)
  assert.equal(review.checkoutBranch, 'topic')
  const final = closer.confirm(review.token, 'remove')
  assert.deepEqual(host.removals, [])
  const result = await closer.execute(final.token)
  assert.equal(result.removed, true)
  assert.deepEqual(host.removals, [['worktree', 'rm', '--environment', 'office', '--worktree', 'identity:api']])
  await assert.rejects(closer.execute(final.token), /review/)
})

const inactive = { ...pane('term_sleep'), ptyId: null, incarnationId: null, agentIdentity: 'claude' }

test('retained panes with no process can be reviewed for removal but never sent terminal.close', async () => {
  const { host, closer } = checkoutHost()
  host.rows = [inactive]
  const first = await closer.review(target.id)
  assert.equal(first.count, 0)
  assert.equal(first.inactiveCount, 1)
  assert.throws(() => closer.confirm(first.token, 'stop'), /review/)
  const review = await closer.review(target.id)
  const final = closer.confirm(review.token, 'remove')
  assert.deepEqual(host.removals, [])
  assert.deepEqual(await closer.execute(final.token), { total: 0, closed: 0, removed: true, uncertain: false })
  assert.deepEqual(host.removals, [['worktree', 'rm', '--environment', 'office', '--worktree', 'identity:api']])
})

test('a sleeping pane waking, moving or disappearing invalidates a removal or stop', async () => {
  for (const action of ['stop', 'remove'] as const) {
    for (const next of [[], [pane('term_sleep')], [{ ...inactive, leafId: 'different' }]]) {
      const { host, closer } = checkoutHost()
      host.rows = [inactive, pane('term_live')]
      const review = await closer.review(target.id)
      assert.equal(review.count, 1)
      const final = closer.confirm(review.token, action)
      host.rows = [...next, pane('term_live')]
      assert.deepEqual(await closeReply(() => closer.execute(final.token)), { blocked: 'terminals' })
      assert.deepEqual(host.removals, [])
    }
  }
})

test('incomplete process identities, duplicate panes and unsafe checkout details remain blocked', async () => {
  const { host, closer } = checkoutHost()
  for (const rows of [[{ ...inactive, ptyId: 'pty' }], [{ ...inactive, incarnationId: 'inc' }],
    [{ ...inactive, incarnationId: undefined }], [inactive, { ...inactive, handle: 'term_other' }]]) {
    host.rows = rows as typeof host.rows
    assert.deepEqual(await closeReply(() => closer.review(target.id)), { blocked: 'terminals' })
  }
  host.rows = [inactive]
  host.worktree.isMainWorktree = true
  assert.deepEqual(await closeReply(() => closer.review(target.id)), { blocked: 'checkout' })
  assert.deepEqual(host.removals, [])
})

test('main, replacement checkout, host changes, unsafe branch policy or new sessions block deletion', async () => {
  for (const reason of ['primary', 'main', 'instance', 'host', 'policy', 'terminal', 'path', 'head', 'git']) {
    const { host, closer } = checkoutHost()
    const review = await closer.review(target.id)
    const final = closer.confirm(review.token, 'remove')
    if (reason === 'primary') host.worktree.isMainWorktree = true
    if (reason === 'git') host.worktree.git.isMainWorktree = true
    if (reason === 'main') host.worktree.branch = host.worktree.git.branch = 'refs/heads/main'
    if (reason === 'instance') host.worktree.instanceId = 'other'
    if (reason === 'host') host.runtime.runtimeId = 'other'
    if (reason === 'policy') host.runtime.capabilities = []
    if (reason === 'terminal') host.rows.push(pane('term_new'))
    if (reason === 'path') host.worktree.path = '/work/other'
    if (reason === 'head') host.worktree.head = 'new'
    await assert.rejects(closer.execute(final.token), reason === 'terminal' ? /terminals/ : /checkout/)
    assert.deepEqual(host.removals, [])
  }
})

test('a refused removal never forces a retry or separately stops terminals', async () => {
  const { host, closer } = checkoutHost()
  host.rows = [pane('term_running')]
  host.removed = false
  const review = await closer.review(target.id)
  const final = closer.confirm(review.token, 'remove')
  const result = await closer.execute(final.token)
  assert.equal(result.removed, false)
  assert.deepEqual(host.removals, [['worktree', 'rm', '--environment', 'office', '--worktree', 'identity:api']])
})

test('Orca removal diagnostics distinguish Git changes, untracked content, sessions and timeouts', async () => {
  for (const [error, expected] of [
    ['Failed to delete worktree at /work/api. M src/one file.ts\n M src/private.ts', { reason: 'changes', example: 'src/one file.ts' }],
    ['Failed to delete worktree at /work/api. ?? node_modules\n    at private stack', { reason: 'untracked', example: 'node_modules' }],
    ['Failed to delete worktree at /work/api. ?? running agent sessions', { reason: 'untracked', example: 'running agent sessions' }],
    ['Worktree has uncommitted or untracked changes.', { reason: 'changes' }],
    ['Refusing to remove worktree with running agent sessions: example', { reason: 'sessions' }],
    ['Worktree is locked by Git.', { reason: 'locked' }],
    ['Worktree has uncommitted or untracked changes, and it contains submodules.', { reason: 'submodules' }],
    ['Failed to delete worktree at /other. ?? secret', undefined],
    ['spawn git ENOENT', { reason: 'gitStart' }],
    ['Failed to delete worktree at /work/api. spawn git.exe ENOENT', { reason: 'gitStart' }],
    ['timeout', { reason: 'timeout' }],
    ['Stopped waiting, but Orca may still be deleting the checkout.', { reason: 'timeout' }],
    ['diagnostic containing private details', undefined]
  ] as const) {
    const { host, closer } = checkoutHost()
    host.error = error
    const review = await closer.review(target.id)
    const final = closer.confirm(review.token, 'remove')
    const result = await closer.execute(final.token)
    assert.equal(result.removed, false)
    assert.deepEqual(result.issue, expected)
    assert.deepEqual(host.removals, [['worktree', 'rm', '--environment', 'office', '--worktree', 'identity:api']])
  }
})

test('a pending receipt stays unconfirmed and does not send a second removal', async () => {
  const { host, closer } = checkoutHost()
  host.removing = true
  const review = await closer.review(target.id)
  const final = closer.confirm(review.token, 'remove')
  const result = await closer.execute(final.token)
  assert.equal(result.removed, false)
  assert.equal(result.uncertain, true)
  assert.deepEqual(result.issue, { reason: 'pending' })
  assert.equal(host.removals.length, 1)
})

function setup() {
  const calls: string[][] = []
  const host = {
    rows: [pane('term_b'), pane('term_a')], now: 100, truncated: false, target, failAt: '', uncertainAt: ''
  }
  const closer = createCloser((id) => host.target.id === id ? host.target : undefined, () => host.now, async (cli, args) => {
    calls.push(args)
    assert.equal(cli, '/orca')
    if (args[1] === 'list') {
      assert.deepEqual(args, ['terminal', 'list', '--environment', 'office', '--worktree', 'identity:api', '--limit', '500'])
      return { terminals: host.rows, totalCount: host.rows.length, truncated: host.truncated }
    }
    const handle = args.at(-1)!
    assert.deepEqual(args, ['terminal', 'close', '--environment', 'office', '--terminal', handle])
    if (host.failAt === handle) throw new Error('connection lost')
    host.rows = host.rows.filter((p) => p.handle !== handle)
    return { close: { handle, ptyKilled: handle !== host.uncertainAt } }
  })
  const stops = () => calls.filter((c) => c[1] === 'close').map((c) => c.at(-1))
  return { host, closer, stops }
}

test('terminal stops require two different single-use confirmations and close exact handles only', async () => {
  const { closer, stops } = setup()
  const first = await closer.review(target.id)
  assert.equal(first.count, 2)
  assert.equal(first.machine, 'Work')
  await assert.rejects(closer.execute(first.token), /review/)
  const final = closer.confirm(first.token, 'stop')
  assert.notEqual(final.token, first.token)
  assert.deepEqual(stops(), [])
  const result = closer.execute(final.token)
  await assert.rejects(closer.execute(final.token), /review/)
  assert.deepEqual(await result, { closed: 2, total: 2, uncertain: false })
  assert.deepEqual(stops(), ['term_a', 'term_b'])
  await assert.rejects(closer.execute(final.token), /review/)
})

// Shapes observed from Orca 1.4.306: a live PTY whose tab was closed, and a pane retained after an operator close.
const detached = (handle: string) => ({ ...pane(handle), orphaned: true, tabId: `pty:${handle}`, leafId: `pty:${handle}` })
const exited = { ...pane('term_done'), incarnationId: null, exitCause: { kind: 'operator_close' } }
type Row = ReturnType<typeof pane>

test('a running terminal whose tab was closed is reviewed and stopped with the others', async () => {
  const { host, closer, stops } = setup()
  host.rows.push(detached('term_c'))
  const first = await closer.review(target.id)
  assert.equal(first.count, 3)
  assert.equal(first.detachedCount, 1)
  const final = closer.confirm(first.token, 'stop')
  assert.deepEqual(await closer.execute(final.token), { closed: 3, total: 3, uncertain: false })
  assert.deepEqual(stops(), ['term_a', 'term_b', 'term_c'])
})

test('a terminal with no tab still needs a complete process identity', async () => {
  for (const row of [{ ...detached('term_c'), incarnationId: null }, { ...detached('term_c'), tabId: 'tab' },
    { ...detached('term_c'), leafId: 'pty:other' }, { ...detached('term_c'), connected: false },
    { ...pane('term_c'), orphaned: undefined }]) {
    const { host, closer, stops } = setup()
    host.rows.push(row as Row)
    await assert.rejects(closer.review(target.id), /terminals/)
    assert.deepEqual(stops(), [])
  }
})

test('a pane Orca reports as exited is retained, never closed, and a restart invalidates approval', async () => {
  const { host, closer, stops } = setup()
  host.rows.push(exited as Row)
  const first = await closer.review(target.id)
  assert.equal(first.count, 2)
  assert.equal(first.inactiveCount, 1)
  assert.deepEqual(await closer.execute(closer.confirm(first.token, 'stop').token), { closed: 2, total: 2, uncertain: false })
  assert.deepEqual(stops(), ['term_a', 'term_b'])

  for (const restart of [{ incarnationId: 'inc' }, { ptyId: 'term_new' }]) {
    const again = setup()
    again.host.rows.push(exited as Row)
    const final = again.closer.confirm((await again.closer.review(target.id)).token, 'stop')
    again.host.rows = again.host.rows.map((r) => r.handle === 'term_done' ? { ...r, ...restart } : r)
    assert.deepEqual(await closeReply(() => again.closer.execute(final.token)), { blocked: 'terminals' })
    assert.deepEqual(again.stops(), [])
  }

  const removal = checkoutHost()
  removal.host.rows = [exited as Row]
  const review = await removal.closer.review(target.id)
  assert.equal(review.count, 0)
  const final = removal.closer.confirm(review.token, 'remove')
  assert.deepEqual(await removal.closer.execute(final.token), { total: 0, closed: 0, removed: true, uncertain: false })
})

test('cancel, expiry, host change, replacement PTY or a new pane invalidate approval', async () => {
  for (const reason of ['cancel', 'timeout', 'host', 'replacement', 'added', 'truncated', 'orphaned']) {
    const { host, closer, stops } = setup()
    const first = await closer.review(target.id)
    const final = closer.confirm(first.token, 'stop')
    if (reason === 'cancel') closer.cancel(final.token)
    if (reason === 'timeout') host.now += 60_000
    if (reason === 'host') host.target = { ...target, env: 'other' }
    if (reason === 'replacement') host.rows[0]!.incarnationId = 'new'
    if (reason === 'added') host.rows.push(pane('term_c'))
    if (reason === 'truncated') host.truncated = true
    if (reason === 'orphaned') host.rows[0]!.orphaned = true
    const blocked = reason === 'timeout' ? 'expired' : reason === 'cancel' ? 'review' : reason === 'host' ? 'target' : 'terminals'
    assert.deepEqual(await closeReply(() => closer.execute(final.token)), { blocked })
    assert.deepEqual(stops(), [])
  }
})

test('missing, ambiguous and cross-workspace terminals are refused before review', async () => {
  for (const rows of [[], [pane('term_a'), pane('term_a')], [{ ...pane('term_a'), worktreeId: 'other' }],
    [{ ...pane('term_a'), connected: false }], [{ ...pane('term_a'), incarnationId: '' }]]) {
    const { host, closer, stops } = setup()
    host.rows = rows
    await assert.rejects(closer.review(target.id), /terminals/)
    assert.deepEqual(stops(), [])
  }
})

test('a disconnect or unverified stop ends the sequence without retry', async () => {
  for (const fault of ['failAt', 'uncertainAt'] as const) {
    const { host, closer, stops } = setup()
    host.rows.push(pane('term_c'))
    host[fault] = 'term_b'
    const first = await closer.review(target.id)
    const final = closer.confirm(first.token, 'stop')
    assert.deepEqual(await closer.execute(final.token), { closed: 1, total: 3, uncertain: true })
    assert.deepEqual(stops(), ['term_a', 'term_b'])
  }
})
