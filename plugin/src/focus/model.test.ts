import { assert, describe, test } from 'orca/testing'
import {
  acknowledge,
  advanceFinished,
  advanceSeen,
  buildSnapshot,
  envName,
  QUIET_ROW_CAP,
  KEEP_UNTIL_DISMISSED,
  isBotWorkspace,
  liveStatus,
  LOCAL_ENV,
  localName,
  parseEnvLabels,
  repeatsName,
  setEnvLabel,
  summaryOf,
  titleOf,
  withFinished,
  type AgentRow,
  type EnvMeta,
  type LiveStatus,
  type Source,
  type WorkspaceRow
} from './model'

function ws(id: string, state: NonNullable<WorkspaceRow['status']>['state'], unread = false, extra: Partial<WorkspaceRow> = {}): WorkspaceRow {
  return {
    id,
    kind: 'worktree',
    name: id,
    project: 'proj',
    projectId: 'p1',
    path: `/work/${id}`,
    branch: id,
    hostId: 'local',
    status: { state, unread, terminalCount: 1, lastActivityAt: 1000 },
    ...extra
  }
}

function agent(state: AgentRow['state'], extra: Partial<AgentRow> = {}): AgentRow {
  return { terminalId: 't', title: null, agent: 'claude', state, stateStartedAt: 500, ...extra }
}

describe('which workspaces show', () => {
  test('an agent working or waiting shows; idle, sleeping and seen-done do not', () => {
    assert.equal(liveStatus(ws('a', 'working')), 'working')
    assert.equal(liveStatus(ws('b', 'permission')), 'input')
    assert.equal(liveStatus(ws('c', 'active')), null)
    assert.equal(liveStatus(ws('d', 'inactive')), null)
    assert.equal(liveStatus(ws('e', 'done', false)), null)
  })

  test('a finished agent you have not opened shows as done', () => {
    assert.equal(liveStatus(ws('a', 'done', true)), 'done')
    assert.equal(liveStatus(ws('b', 'inactive', true)), 'done')
  })

  test('a blocked or waiting agent counts as needing you even if the workspace says working', () => {
    assert.equal(liveStatus(ws('a', 'working'), [agent('working'), agent('blocked')]), 'input')
    assert.equal(liveStatus(ws('b', 'active'), [agent('waiting')]), 'input')
    assert.equal(liveStatus(ws('c', 'active'), [agent('working')]), 'working')
  })

  test('a workspace under .orca/bots or without a project is a bot', () => {
    assert.ok(isBotWorkspace(ws('bot', 'working', false, { projectId: null, project: null, kind: 'folder', path: '/Users/x/.orca/bots/bot-1' })))
    assert.ok(isBotWorkspace(ws('win', 'working', false, { path: 'C:\\Users\\x\\.orca\\bots\\bot-1' })))
    assert.ok(!isBotWorkspace(ws('a', 'working')))
  })
})

describe('seen linger', () => {
  test('manual retention has no expiry and only keeps missing rows during an outage', () => {
    const later = 30 * 86_400_000
    const live = new Map([['here', null]])
    const memory = { here: 100, offline: 200, removed: 300 }
    assert.deepEqual(advanceSeen(new Set(), live, memory, later, KEEP_UNTIL_DISMISSED, (id) => id === 'offline'),
      { here: 100, offline: 200 })
  })

  test('with linger 0 a done row drops as soon as it is opened', () => {
    const live = new Map([['a', null]])
    assert.deepEqual(advanceSeen(new Set(['a']), live, {}, 10_000, 0), {})
  })

  test('with linger N a just-opened row stays N minutes, then drops', () => {
    const live = new Map([['a', null]])
    const memory = advanceSeen(new Set(['a']), live, {}, 10_000, 5)
    assert.deepEqual(memory, { a: 10_000 })
    assert.deepEqual(advanceSeen(new Set(), live, memory, 10_000 + 4 * 60_000, 5), { a: 10_000 })
    assert.deepEqual(advanceSeen(new Set(), live, memory, 10_000 + 5 * 60_000, 5), {})
  })

  test('a lingering row that starts working again leaves seen-memory', () => {
    const live = new Map<string, 'working' | null>([['a', 'working']])
    assert.deepEqual(advanceSeen(new Set(), live, { a: 1 }, 2, 60), {})
  })

  test('a removed workspace is not remembered', () => {
    assert.deepEqual(advanceSeen(new Set(['gone']), new Map(), {}, 1, 60), {})
  })
})

describe('finished work', () => {
  const live = (entries: [string, LiveStatus | null][]) => new Map<string, LiveStatus | null>(entries)

  test('a workspace that was busy and is not any more is remembered as finished', () => {
    const { finished, busy } = advanceFinished(new Set(['a', 'b']), live([['a', null], ['b', 'working'], ['c', 'input']]), {}, 50)
    assert.deepEqual(finished, { a: 50 })
    assert.deepEqual([...busy].sort(), ['b', 'c'])
  })

  test('the mark stays across refreshes and keeps its time', () => {
    assert.deepEqual(advanceFinished(new Set(), live([['a', null]]), { a: 50 }, 99).finished, { a: 50 })
  })

  test('the mark goes when the agent starts again or the workspace is gone', () => {
    assert.deepEqual(advanceFinished(new Set(), live([['a', 'working']]), { a: 50, gone: 60 }, 99).finished, {})
  })

  test('a workspace that never worked is not marked', () => {
    assert.deepEqual(advanceFinished(new Set(), live([['a', null]]), {}, 99).finished, {})
  })

  test('rows that could not be read keep their mark and their busy state', () => {
    const unreadable = (id: string) => id.startsWith('env ')
    const { finished, busy } = advanceFinished(new Set(['env x']), live([]), { 'env y': 5 }, 99, unreadable)
    assert.deepEqual(finished, { 'env y': 5 })
    assert.deepEqual([...busy], ['env x'])
  })

  test('a finished mark reads as done, under a busy status but over nothing', () => {
    const merged = withFinished(live([['a', null], ['b', 'working'], ['c', null]]), { a: 1, b: 2 })
    assert.deepEqual([...merged], [['a', 'done'], ['b', 'working'], ['c', null]])
  })

  test('opening a workspace removes its mark only', () => {
    assert.deepEqual(acknowledge({ a: 1, b: 2 }, 'a'), { b: 2 })
    assert.deepEqual(acknowledge({ b: 2 }, 'a'), { b: 2 })
  })
})

describe('row text', () => {
  test('prefers the agent that needs you, and its task title over the tab title', () => {
    const info = summaryOf([
      agent('working', { agent: 'codex', title: 'tab', stateStartedAt: 900 }),
      agent('blocked', { agent: 'claude', title: 'tab2', task: { title: 'Fix login' }, stateStartedAt: 100 })
    ])
    assert.deepEqual(info, { agent: 'claude', summary: 'Fix login', since: 100 })
  })

  test('no agents gives no summary', () => {
    assert.deepEqual(summaryOf([]), { agent: null, summary: null, since: null })
  })
})

describe('names', () => {
  test('parses environment lines and ignores comments and junk', () => {
    assert.deepEqual(parseEnvLabels('# mine\nlocal = 🏠 집\n\nnonsense\nOrca-Work = 🏢 회사\n = x\n'), [
      { key: 'local', label: '🏠 집' },
      { key: 'orca-work', label: '🏢 회사' }
    ])
  })

  test('an environment is named by its id or its Orca name, else keeps Orca\'s name', () => {
    const labels = parseEnvLabels('local = 🏠 집\norca-Work = 🏢 회사\ne-9 = 💻 맥북')
    assert.equal(envName({ id: LOCAL_ENV, name: LOCAL_ENV }, labels), '🏠 집')
    assert.equal(envName({ id: 'e-1', name: 'orca-Work' }, labels), '🏢 회사')
    assert.equal(envName({ id: 'e-9', name: 'orca-Laptop' }, labels), '💻 맥북')
    assert.equal(envName({ id: 'e-2', name: 'orca-Other' }, labels), 'orca-Other')
    assert.equal(envName({ id: LOCAL_ENV, name: LOCAL_ENV }, [], localName('darwin')), 'This Mac')
    assert.equal(envName({ id: LOCAL_ENV, name: LOCAL_ENV }, []), 'This computer')
    assert.equal(localName('win32', ' BOB-PC '), 'This PC (BOB-PC)')
    assert.equal(localName('win32'), 'This PC')
    assert.equal(localName('darwin', 'mini'), 'This Mac (mini)')
    assert.equal(localName('linux', 'box'), 'This computer (box)')
  })

  test('a row is titled project and workspace, without saying the same thing twice', () => {
    assert.equal(titleOf('pixel-game', 'main'), 'pixel-game · main')
    assert.equal(titleOf('my-project', 'My-Project'), 'My-Project')
    assert.equal(titleOf('', '비서'), '비서')
  })
})

describe('sections', () => {
  const DAY = 86_400_000
  const NOW = 100 * DAY
  const local: EnvMeta = { id: LOCAL_ENV, name: LOCAL_ENV, error: null }
  const work: EnvMeta = { id: 'e-work', name: 'orca-Work', error: null }
  const laptop: EnvMeta = { id: 'e-lap', name: 'orca-Laptop', error: null }

  /** A workspace last active `daysAgo` days before NOW. */
  function src(id: string, state: NonNullable<WorkspaceRow['status']>['state'], extra: Partial<Source> & { daysAgo?: number; unread?: boolean; project?: string } = {}): Source {
    const { daysAgo = 1, unread = false, project = 'proj', ...rest } = extra
    const row = ws(id, state, unread, { project, status: { state, unread, terminalCount: 1, lastActivityAt: NOW - daysAgo * DAY } })
    return { env: LOCAL_ENV, ws: row, agents: [], bot: false, ...rest }
  }

  function build(sources: Source[], extra: { envs?: EnvMeta[]; pins?: string[]; labels?: string; seen?: Record<string, number> } = {}) {
    const live = new Map<string, LiveStatus | null>(sources.map((s) => [s.ws.id, liveStatus(s.ws, s.agents)]))
    return buildSnapshot({
      envs: extra.envs ?? [local],
      sources,
      live,
      seen: extra.seen ?? {},
      pins: extra.pins ?? [],
      options: { labels: parseEnvLabels(extra.labels ?? ''), localName: 'This PC (BOB)' },
      now: NOW
    })
  }
  const ids = (items: { id: string }[]) => items.map((i) => i.id)

  test('recent idle workspaces follow live work without affecting live counts', () => {
    const recentShell = src('qwen', 'active', { daysAgo: 0 })
    const snapshot = build([src('run', 'working'), src('nap', 'inactive'), recentShell, src('old', 'inactive', { daysAgo: 8 })])
    const [section] = snapshot.environments
    assert.deepEqual(ids(section!.active), ['run', 'qwen', 'nap'])
    assert.deepEqual(ids(section!.older), ['old'])
    assert.equal(section!.olderHidden, 0)
    assert.deepEqual(snapshot.counts, { input: 0, working: 1, done: 0, seen: 0 })
  })

  test('Quiet starts exactly at 72 hours and needs a known positive timestamp', () => {
    const at = NOW - 72 * 60 * 60 * 1000
    const entries = [at - 1, at, at + 1, 0, null, NOW + 1].map((time, i) => {
      const source = src(String(i), 'inactive')
      source.ws.status!.lastActivityAt = time
      return source
    })
    const [section] = build(entries).environments
    assert.deepEqual(ids(section!.older), ['1', '0'])
    assert.deepEqual(ids(section!.active).sort(), ['2', '3', '4', '5'])
  })

  test('the fold lists quiet rows up to the row cap and counts the rest', () => {
    const many = Array.from({ length: QUIET_ROW_CAP + 4 }, (_, i) => src(`q${i}`, 'inactive', { daysAgo: i + 3 }))
    const [section] = build([...many, src('recent', 'inactive')]).environments
    assert.deepEqual(ids(section!.active), ['recent'])
    assert.equal(section!.older.length, QUIET_ROW_CAP)
    assert.equal(section!.older[0]!.id, 'q0')
    assert.equal(section!.olderHidden, 4)
  })

  test('a starred workspace stays on top of its section, quiet or old, and counts like a live row', () => {
    const snap = build([src('run', 'working'), src('fav', 'inactive', { daysAgo: 20 }), src('busyfav', 'permission')], { pins: ['fav', 'busyfav'] })
    const [section] = snap.environments
    assert.deepEqual(section!.pinned.map((i) => [i.id, i.status, i.pinned]), [['busyfav', 'input', true], ['fav', 'idle', true]])
    assert.deepEqual(ids(section!.active), ['run'])
    assert.deepEqual(section!.older, [])
    assert.equal(snap.counts.input, 1)
  })

  test('rows needing you come first, then done, then working; newest first within a status', () => {
    const [section] = build([
      src('old', 'working', { daysAgo: 2 }),
      src('new', 'working', { daysAgo: 1 }),
      src('ask', 'permission', { daysAgo: 5 }),
      src('fin', 'inactive', { unread: true, daysAgo: 4 })
    ]).environments
    assert.deepEqual(ids(section!.active), ['ask', 'fin', 'new', 'old'])
  })

  test('a row you opened lingers as seen instead of folding', () => {
    const [section] = build([src('a', 'inactive')], { seen: { a: NOW } }).environments
    assert.deepEqual(section!.active.map((i) => [i.id, i.status]), [['a', 'seen']])
    assert.deepEqual(section!.older, [])
  })

  test('a hidden project drops its quiet rows but still shows live ones', () => {
    const [section] = build([src('quiet', 'inactive', { hidden: true }), src('busy', 'working', { hidden: true })]).environments
    assert.deepEqual(ids(section!.active), ['busy'])
    assert.deepEqual(section!.older, [])
  })

  test('each environment gets its own section, in the order the names are written', () => {
    const snap = build([src('home', 'working'), src('office', 'working', { env: 'e-work' }), src('lap', 'inactive', { env: 'e-lap' })], {
      envs: [local, laptop, work],
      labels: 'orca-Work = 🏢 회사\nlocal = 🏠 집'
    })
    assert.deepEqual(
      snap.environments.map((s) => [s.name, s.here, ids(s.active), ids(s.older)]),
      [
        ['🏢 회사', false, ['office'], []],
        ['🏠 집', true, ['home'], []],
        ['orca-Laptop', false, ['lap'], []]
      ]
    )
  })

  test('without names, this machine comes first and the rest follow by name', () => {
    const snap = build([], { envs: [work, laptop, local] })
    assert.deepEqual(snap.environments.map((s) => s.name), ['This PC (BOB)', 'orca-Laptop', 'orca-Work'])
  })

  test('an environment that could not be read keeps its section and says why', () => {
    const snap = build([src('home', 'working')], { envs: [local, { ...work, error: 'timed out' }] })
    const section = snap.environments[1]!
    assert.equal(section.error, 'timed out')
    assert.deepEqual([section.active, section.older], [[], []])
  })

  test('working and waiting bots surface outside the fold without a pin', () => {
    const snap = build([src('ws', 'working'), src('bot-a', 'working', { bot: true }), src('bot-b', 'inactive', { bot: true }), src('bot-c', 'permission', { bot: true })], { pins: ['bot-b'] })
    assert.deepEqual(ids(snap.environments[0]!.active), ['ws'])
    assert.deepEqual(snap.bots.pinned.map((b) => [b.id, b.pinned, b.status]), [['bot-b', true, 'idle']])
    assert.deepEqual(ids(snap.bots.active!), ['bot-c', 'bot-a'])
    assert.deepEqual(snap.bots.folded, [])
  })

  test('a bot surfaces its linked project activity on the same machine without duplicate totals', () => {
    const home = src('Editor', 'inactive', { bot: true })
    const peer = src('other', 'inactive', { bot: true, botName: 'Editor', env: 'e-work' })
    const run = src('build', 'working', { botName: 'Editor' })
    const wait = src('review', 'permission', { botName: 'Editor' })
    const snap = build([run, home, peer, wait], { envs: [local, work] })
    assert.deepEqual(snap.bots.active!.map((b) => b.id), ['Editor'])
    assert.deepEqual(snap.bots.active![0]!.linked?.map((p) => p.status), ['input', 'working'])
    assert.deepEqual(ids(snap.bots.folded), ['other'])
    assert.deepEqual(snap.counts, { working: 1, input: 1, done: 0, seen: 0 })
    assert.equal(build([home, run], { pins: ['Editor'] }).bots.pinned[0]!.linked?.length, 1)
    assert.deepEqual(build([home, src('build', 'inactive', { botName: 'Editor' })]).bots.active, [])
    assert.deepEqual(build([home, run, { ...peer, env: LOCAL_ENV }]).bots.active, [])
  })

  test('counts include active bots only once even when pinned', () => {
    const sources = [src('ws', 'working'), src('bot-a', 'working', { bot: true }), src('bot-c', 'permission', { bot: true })]
    assert.deepEqual(build(sources).counts, { working: 2, input: 1, done: 0, seen: 0 })
    assert.deepEqual(build(sources, { pins: ['bot-c'] }).counts, { working: 2, input: 1, done: 0, seen: 0 })
  })

  test('a row says its project and workspace; a bot only its name', () => {
    const snap = build([src('main', 'working', { project: 'pixel-game' }), src('비서', 'working', { bot: true })])
    assert.equal(snap.environments[0]!.active[0]!.title, 'pixel-game · main')
    assert.equal(snap.bots.active![0]!.title, '비서')
  })
})

describe('writing an environment name', () => {
  test('adds a line, replaces it in place, and removes it when empty', () => {
    assert.equal(setEnvLabel('', ['local'], '🏢 회사'), 'local = 🏢 회사')
    assert.equal(setEnvLabel('# c\nlocal = a\ne-1 = b', ['local'], 'x'), '# c\nlocal = x\ne-1 = b')
    assert.equal(setEnvLabel('local = a\ne-1 = b', ['local'], '  '), 'e-1 = b')
    assert.equal(setEnvLabel('local = a', ['e-1'], 'b'), 'local = a\ne-1 = b')
  })

  test('a line keyed by the Orca name is replaced by one keyed by the id, whatever the case', () => {
    assert.equal(setEnvLabel('local = a\norca-Work = old', ['e-1', 'ORCA-work'], 'new'), 'local = a\ne-1 = new')
    assert.equal(setEnvLabel('E-1 = old\nOrca-Work = older', ['e-1', 'orca-work'], 'new'), 'e-1 = new')
  })

  test('what it writes reads back through parseEnvLabels', () => {
    const text = setEnvLabel(setEnvLabel('', ['local'], '🏢 회사'), ['e-1'], '🏠 집')
    assert.deepEqual(parseEnvLabels(text), [{ key: 'local', label: '🏢 회사' }, { key: 'e-1', label: '🏠 집' }])
  })
})

test('a snapshot survives JSON unchanged: no undefined values for Orca to refuse', () => {
  const snap = buildSnapshot({
    envs: [{ id: LOCAL_ENV, name: LOCAL_ENV, error: null }, { id: 'e-1', name: 'orca-Work', error: null }],
    sources: [],
    live: new Map(),
    seen: {},
    pins: [],
    options: { labels: [], localName: 'This PC' },
    now: 1
  } as never)
  assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap)
})

describe('a line under a row that repeats its name', () => {
  test('is the same name apart from emoji, case and punctuation', () => {
    assert.equal(repeatsName('Bob-bot', '👑 Bob-bot'), true)
    assert.equal(repeatsName('👑 Bob-bot', 'bob bot'), true)
    assert.equal(repeatsName('비서 메일 정리', '비서'), true)
    assert.equal(repeatsName('Fix the login bug', 'api · Fix login', 'api'), false)
    assert.equal(repeatsName(null, 'x'), false)
    assert.equal(repeatsName('👑', '👑 Bob-bot'), false)
  })
})

describe('a state Orca forgot to clear', () => {
  const working = (terminalCount: number, unread = false) => ws('w', 'working', unread, { status: { state: 'working', unread, terminalCount, lastActivityAt: 1000 } })
  const agent = (state: AgentRow['state']): AgentRow => ({ terminalId: 't', title: null, agent: 'claude', state, stateStartedAt: 1, task: null })

  test('no live terminal: not working, done only when unread', () => {
    assert.equal(liveStatus(working(0), [agent('working')], true), null)
    assert.equal(liveStatus(working(0, true), [], true), 'done')
  })

  test('an answered agent list without a live agent: not working; a failed read does not decide', () => {
    assert.equal(liveStatus(working(1), [], true), null)
    assert.equal(liveStatus(working(1), [agent('done')], true), null)
    assert.equal(liveStatus(working(1), [], false), 'working')
    assert.equal(liveStatus(working(1), [agent('working')], true), 'working')
    assert.equal(liveStatus(working(1), [agent('waiting')], true), 'input')
  })

  test('a waiting prompt of a closed terminal does not need you', () => {
    const permission = ws('p', 'permission', false, { status: { state: 'permission', unread: false, terminalCount: 0, lastActivityAt: 1 } })
    assert.equal(liveStatus(permission, [], true), null)
  })
})
