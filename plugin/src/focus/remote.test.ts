import { assert, describe, test } from 'orca/testing'
import { HEADLESS_SESSION, headlessPsRow, psResult } from './fixtures'
import { desktopClientPath, resourcesPath, type RevealTarget } from './desktop'
import { liveStatus, summaryOf } from './model'
import { chatSession, createCliRemote, localActivityFromPs, PANEL_PLUGIN, remoteId, resolveCli, selectorOf, sourcesFromPs } from './remote'

describe('reading a paired environment', () => {
  const sources = sourcesFromPs('e-work', psResult)
  const byName = (name: string) => sources.find((s) => s.ws.name === name)!

  test('every workspace but the archived one becomes a row of that environment', () => {
    assert.deepEqual(sources.map((s) => s.ws.name), ['my-project', 'main', 'srv2-ocr-upgrade', '👑 Lead bot'])
    assert.ok(sources.every((s) => s.env === 'e-work' && s.ws.hostId === 'runtime:e-work'))
  })

  test('a row keeps its project, branch and last activity', () => {
    const row = byName('main').ws
    assert.equal(row.project, 'pixel-game')
    assert.equal(row.projectId, '22222222-2222-4222-8222-222222222222')
    assert.equal(row.branch, 'main')
    assert.equal(row.kind, 'worktree')
    assert.equal(row.status?.lastActivityAt, 1796919136272)
  })

  test('idle age uses the later of workspace activity and output, keeping completion identity separate', () => {
    for (const [activity, output] of [[100, 200], [200, 100]] as const) {
      const [source] = sourcesFromPs('office', { worktrees: [
        { ...psResult.worktrees[0], lastActivityAt: activity, lastOutputAt: output }
      ] })
      assert.equal(source!.ws.status?.lastActivityAt, 200)
      assert.equal(source!.ws.status?.lastOutputAt, output)
    }
  })

  test('status follows the same rules as this machine', () => {
    assert.equal(liveStatus(byName('my-project').ws, byName('my-project').agents), null)
    assert.equal(liveStatus(byName('main').ws, byName('main').agents), null)
    assert.equal(liveStatus(byName('srv2-ocr-upgrade').ws, byName('srv2-ocr-upgrade').agents), 'working')
    assert.equal(liveStatus(byName('👑 Lead bot').ws, byName('👑 Lead bot').agents), 'done')
  })

  test('an agent brings its task title, else its conversation name; unknown states are skipped', () => {
    assert.deepEqual(summaryOf(byName('main').agents), { agent: 'claude', summary: 'Sword trail effect, second pass', since: 1796909424126 })
    assert.equal(byName('srv2-ocr-upgrade').agents.length, 1)
    assert.equal(summaryOf(byName('srv2-ocr-upgrade').agents).summary, 'Upgrade the OCR model')
  })

  test("a bot's home is a bot with no project", () => {
    const bot = byName('👑 Lead bot')
    assert.equal(bot.bot, true)
    assert.equal(bot.ws.project, null)
    assert.equal(bot.ws.kind, 'folder')
    assert.ok(sources.filter((s) => s.bot).length === 1)
  })

  test('a row id carries the selector that opens it there', () => {
    const id = byName('my-project').ws.id
    assert.equal(id, remoteId('e-work', 'identity:wt2:local:33333333-3333-4333-8333-333333333333'))
    assert.equal(selectorOf('e-work', id), 'identity:wt2:local:33333333-3333-4333-8333-333333333333')
  })

  test('an answer without rows gives none', () => {
    assert.deepEqual(sourcesFromPs('e', null), [])
    assert.deepEqual(sourcesFromPs('e', { worktrees: 'nope' }), [])
  })

  test('an empty agent list needs a live terminal and corroborating sidebar state to show activity', () => {
    const status = (sidebarStatus: string, liveTerminalCount = 1) => {
      const [s] = sourcesFromPs('work', { worktrees: [
        { ...psResult.worktrees[0], status: 'working', sidebarStatus, liveTerminalCount }
      ] })
      return liveStatus(s!.ws, s!.agents, s!.agentsKnown, s!.bot)
    }
    assert.equal(status('working'), 'working')
    assert.equal(status('active'), null)
    assert.equal(status('working', 0), null)
  })

  test('a conflicting tab title is discarded only on the exact host, worktree and terminal', () => {
    const server = { ...psResult.worktrees[2]!, identity: { key: 'server' } }
    const tab = { worktreeId: server.worktreeId, handle: 'term_1', title: 'Upgrade the OCR model | my-project' }
    const result = { worktrees: [psResult.worktrees[0], server], terminals: [tab] }
    const work = sourcesFromPs('work', result)[1]!
    assert.equal(work.agents[0]?.title, null)
    assert.equal(work.conflictingTitle, true)
    assert.equal(work.worktreeId, tab.worktreeId)
    assert.equal(work.agents[0]?.terminalId, 'term_1')
    assert.equal(localActivityFromPs(result).get('identity:server')?.conflictingTitle, true)
    for (const change of [{ handle: 'other' }, { worktreeId: 'another' }, { orphaned: true }, { title: 'Note | draft' }]) {
      const other = sourcesFromPs('elsewhere', { ...result, terminals: [{ ...tab, ...change }] })[1]!
      assert.equal(other.agents[0]?.title, 'Upgrade the OCR model')
    }
  })

  test('a stalled tab list does not keep an otherwise healthy paired host offline', async () => {
    const remote = createCliRemote('orca', async (_cli, args) => {
      if (args[0] === 'environment') return { environments: [{ id: 'work', name: 'Work' }] }
      if (args[0] === 'terminal') return new Promise(() => {})
      return psResult
    })
    const { envs, sources } = await remote.read()
    assert.equal(envs[0]?.error, null)
    assert.equal(sources.length, 4)
  })

  test('only a newer live program signal can supersede a completed hook', () => {
    const ended = Date.now() - 10_000
    const status = (state: string, observedAt: number, liveTerminalCount = 1) => {
      const [s] = sourcesFromPs('work', { worktrees: [{
        ...psResult.worktrees[0], liveTerminalCount, sidebarStatus: 'done',
        agents: [{ state: 'done', agentType: 'codex', hasLivePty: true, stateStartedAt: ended - 1000,
          updatedAt: ended, programStatus: { state, observedAt } }]
      }] })
      return liveStatus(s!.ws, s!.agents, s!.agentsKnown)
    }
    assert.equal(status('working', ended + 1), 'working')
    assert.equal(status('blocked', ended + 1), 'input')
    assert.equal(status('working', ended - 1), null)
    assert.equal(status('working', ended + 1, 0), null)
    assert.equal(status('idle', ended + 1), null)
  })

  test('a fresh Codex spinner belongs only to its own live pane and checkout', () => {
    const now = Date.now()
    const agent = { state: 'done', agentType: 'codex', paneKey: 'tab:leaf', updatedAt: now - 4000 }
    const status = (change = {}, agents = [agent]) => {
      const [s] = sourcesFromPs('work', {
        worktrees: [{ ...psResult.worktrees[0], agents, sidebarStatus: 'done' }],
        terminals: [{ worktreeId: psResult.worktrees[0]!.worktreeId, tabId: 'tab', leafId: 'leaf',
          handle: 'term_1', agentIdentity: 'codex', connected: true, title: '⠙ Review | my-project', lastOutputAt: now, ...change }]
      })
      return liveStatus(s!.ws, s!.agents, s!.agentsKnown)
    }
    assert.equal(status(), 'working')
    assert.equal(status({}, []), 'working')
    for (const change of [{ worktreeId: 'elsewhere' }, { leafId: 'another' }, { orphaned: true },
      { connected: false }, { agentIdentity: null }, { title: 'Review | my-project' }, { lastOutputAt: now - 5000 }]) {
      assert.equal(status(change), null)
    }
    assert.equal(status({ lastOutputAt: now - 60_000 }, []), null)
  })
})

describe('finding the Orca CLI', () => {
  const cli = (execPath: string, platform: string, named?: string) => resolveCli(platform, resourcesPath(execPath, platform, named))
  const installed = 'C:\\Users\\me\\AppData\\Local\\Programs\\orca\\resources'

  test('on macOS it is the one inside the app this worker runs in', () => {
    for (const exec of ['Frameworks/Orca Helper.app/Contents/MacOS/Orca Helper', 'Resources/runtime/bun-aot/orca-runtime']) {
      assert.equal(cli('/Applications/Orca.app/Contents/' + exec, 'darwin'), '/Applications/Orca.app/Contents/Resources/bin/orca')
    }
  })

  test('on Windows it is orca.exe in resources\\bin next to Orca.exe', () => {
    assert.equal(cli('C:\\Users\\me\\AppData\\Local\\Programs\\orca\\Orca.exe', 'win32'), installed + '\\bin\\orca.exe')
    assert.equal(cli('C:/Program Files/Orca/Orca.exe', 'win32'), 'C:\\Program Files\\Orca\\resources\\bin\\orca.exe')
  })

  test('on Windows it is the same one when Orca runs the worker on its bundled runtime', () => {
    assert.equal(cli(installed + '\\runtime\\bun-aot\\orca-runtime.exe', 'win32'), installed + '\\bin\\orca.exe')
    assert.equal(cli('D:\\data\\bun-aot\\orca-runtime-0123.exe', 'win32', installed), installed + '\\bin\\orca.exe')
  })

  test('elsewhere, or when the runtime is not Orca, it is `orca` on PATH', () => {
    assert.equal(cli('C:\\tools\\node.exe', 'win32'), 'orca')
    assert.equal(cli('C:\\tools\\node.exe', 'win32', 'resources'), 'orca')
    assert.equal(cli('/usr/bin/node', 'darwin'), 'orca')
    assert.equal(cli('/usr/bin/node', 'linux'), 'orca')
  })
})

describe('paired workspace navigation', () => {
  const source = sourcesFromPs('work / pc', psResult)[2]!
  const worktreeId = source.worktreeId!
  const scope = ['--environment', source.env, '--worktree', 'identity:wt2:local:5e21']
  const worktree = { id: worktreeId, identity: { key: 'wt2:local:5e21' }, hostId: 'local', isArchived: false,
    path: source.ws.path, git: { path: source.ws.path } }
  const live = { worktreeId, executionHostId: 'local', connected: true, orphaned: false, ptyId: 'pty', incarnationId: 'inc' }
  const inactive = { ...live, ptyId: null, incarnationId: null, handle: 'term_1', tabId: 'old', leafId: 'leaf' }
  const created = { ...live, handle: 'term_new', tabId: 'new', paneKey: 'new:split' }

  test('the desktop client comes from the running macOS or Windows app', () => {
    const client = 'app.asar.unpacked/out/cli/runtime/client.js'
    assert.equal(desktopClientPath(resourcesPath('/Applications/Orca.app/Contents/MacOS/Orca', 'darwin')),
      '/Applications/Orca.app/Contents/Resources/' + client)
    assert.equal(desktopClientPath(resourcesPath('C:\\Program Files\\Orca\\Orca.exe', 'win32')),
      'C:/Program Files/Orca/resources/' + client)
    assert.equal(desktopClientPath(resourcesPath('C:\\Program Files\\Orca\\resources\\runtime\\bun-aot\\orca-runtime.exe', 'win32')),
      'C:/Program Files/Orca/resources/' + client)
    assert.equal(desktopClientPath(resourcesPath('C:\\bin\\node.exe', 'win32')), null)
    assert.equal(desktopClientPath(resourcesPath('/usr/bin/node', 'darwin')), null)
  })

  test('uses the current agent pane over an unrelated shell and skips orphaned panes', async () => {
    const calls: RevealTarget[] = []
    const remote = createCliRemote('default', async (cli, args) => {
      assert.equal(cli, 'custom CLI')
      assert.deepEqual(args, ['terminal', 'list', '--environment', source.env, '--worktree', 'identity:wt2:local:5e21'])
      return { terminals: [
        { ...live, handle: 'term_1', tabId: 'orphan', orphaned: true },
        { ...live, handle: 'term_2', tabId: 'other' },
        { ...live, handle: 'term_1', tabId: 'agent', leafId: 'split' }
      ] }
    }, async (target) => { calls.push(target); return true })
    assert.equal(await remote.open!(source, 'custom CLI', () => true), true)
    assert.deepEqual(calls, [{ executionHostId: 'runtime:work%20%2F%20pc', worktreeId, tabId: 'agent', leafId: 'split' }])
  })

  test('an empty checkout gets one plain shell revealed on this desktop', async () => {
    for (const revealed of [true, false]) {
      const calls: string[][] = []
      const targets: RevealTarget[] = []
      const remote = createCliRemote('orca', async (_, args) => {
        calls.push(args)
        if (args[1] === 'list') return { terminals: [], totalCount: 0, truncated: false }
        if (args[1] === 'show') return { worktree }
        return { terminal: created }
      }, async (target) => { targets.push(target); return revealed })
      assert.equal(await remote.open!(source, '', () => true), revealed)
      assert.deepEqual(calls, [['terminal', 'list', ...scope], ['worktree', 'show', ...scope], ['terminal', 'create', ...scope]])
      assert.deepEqual(targets, [{ executionHostId: source.ws.hostId, worktreeId, tabId: 'new', leafId: 'split' }])
    }
  })

  // Orca 1.4.328 lists a sleeping tab as `connected: false`; earlier versions said true.
  test('a checkout with only sleeping tabs reveals one of them instead of creating a shell', async () => {
    for (const connected of [false, true]) {
      const targets: RevealTarget[] = []
      const remote = createCliRemote('orca', async (_, args) => {
        assert.equal(args[1], 'list')
        return { terminals: [{ ...inactive, connected }], totalCount: 1, truncated: false }
      }, async (target) => { targets.push(target); return true })
      assert.equal(await remote.open!(source, '', () => true), true)
      assert.deepEqual(targets, [{ executionHostId: source.ws.hostId, worktreeId, tabId: 'old', leafId: 'leaf' }])
    }
  })

  test('incomplete or ambiguous inventories never trigger creation', async () => {
    for (const result of [{ terminals: [] }, { terminals: [], truncated: true, totalCount: 0 },
      { terminals: [], truncated: false, totalCount: 1 },
      ...[{ ...inactive, orphaned: true }, { ...inactive, incarnationId: undefined }]
        .map((pane) => ({ terminals: [pane], totalCount: 1, truncated: false }))]) {
      const remote = createCliRemote('orca', async (_, args) => {
        assert.equal(args[1], 'list')
        return result
      }, async () => { throw new Error('unexpected navigation') })
      assert.equal(await remote.open!(source, '', () => true), false)
    }
  })

  test('a changed checkout, superseded click or mismatched receipt never activates another pane', async () => {
    for (const reason of ['moved', 'archived', 'superseded', 'receipt', 'late']) {
      let current = true
      let createdCount = 0
      const remote = createCliRemote('orca', async (_, args) => {
        if (args[1] === 'list') return { terminals: [], totalCount: 0, truncated: false }
        if (args[1] === 'show') {
          if (reason === 'superseded') current = false
          return { worktree: { ...worktree, isArchived: reason === 'archived', id: reason === 'moved' ? 'other' : worktree.id } }
        }
        if (reason === 'late') current = false
        createdCount++
        return { terminal: { ...created, worktreeId: reason === 'receipt' ? 'other' : worktreeId } }
      }, async () => { throw new Error('unexpected navigation') })
      assert.equal(await remote.open!(source, '', () => current), false)
      assert.equal(createdCount, ['receipt', 'late'].includes(reason) ? 1 : 0)
    }
  })

  test('a lost connection, incomplete result or changed worktree never moves the desktop', async () => {
    for (const result of [null, {}, { terminals: [{ worktreeId: 'wrong', tabId: 'tab' }] }]) {
      const remote = createCliRemote('orca', async () => {
        if (!result) throw new Error('offline')
        return result
      }, async () => { throw new Error('unexpected navigation') })
      await assert.rejects(remote.open!(source, '', () => true), /offline|workspace changed/)
    }
  })
})

describe('a headless worker (structured chat, no terminal)', () => {
  const agent = headlessPsRow.agents[0]!
  const withAgent = (extra: Record<string, unknown>, row: Record<string, unknown> = {}) =>
    ({ worktrees: [{ ...headlessPsRow, ...row, agents: [{ ...agent, ...extra }] }] })
  const paired = (result: unknown) => sourcesFromPs('e-work', result)[0]!
  const status = (s: ReturnType<typeof paired>) => liveStatus(s.ws, s.agents, s.agentsKnown, s.bot)

  test('shows as working, or needing input, on a paired row and on this machine', () => {
    assert.equal(status(paired({ worktrees: [headlessPsRow] })), 'working')
    assert.equal(status(paired(withAgent({ state: 'waiting' }))), 'input')
    assert.equal(status(paired(withAgent({ state: 'blocked' }, { status: 'permission', sidebarStatus: 'permission' }))), 'input')
    const local = localActivityFromPs({ worktrees: [headlessPsRow] }).get(`identity:${headlessPsRow.identity.key}`)!
    assert.equal(local.status.terminalCount, 0)
    assert.equal(liveStatus({ ...paired({ worktrees: [headlessPsRow] }).ws, status: local.status }, local.agents, local.agentsKnown, false), 'working')
  })

  test('a terminal agent whose terminal was closed, or a finished chat, stays quiet whatever the row says', () => {
    const { structuredHostOwned: _owned, ...terminalAgent } = agent
    assert.equal(status(paired({ worktrees: [{ ...headlessPsRow, agents: [terminalAgent] }] })), null)
    assert.equal(status(paired(withAgent({ structuredHostOwned: false }))), null)
    assert.equal(status(paired(withAgent({ state: 'done' }))), null)
    assert.equal(status(paired({ worktrees: [{ ...headlessPsRow, agents: [] }] })), null)
  })

  test('a click selects the chat tab of the most urgent headless agent', () => {
    const source = paired({ worktrees: [headlessPsRow] })
    assert.equal(chatSession(source.agents), HEADLESS_SESSION)
    assert.equal(chatSession(paired(withAgent({ state: 'done' })).agents), undefined)
    // A terminal agent waiting for you comes first.
    const waiting = { address: 'term_1', state: 'waiting', agentType: 'codex', stateStartedAt: 1 }
    assert.equal(chatSession(sourcesFromPs('e-work', { worktrees: [{ ...headlessPsRow, liveTerminalCount: 1,
      agents: [agent, waiting] }] })[0]!.agents), undefined)
  })

  test('opens the chat on this desktop once its host has it, else falls back to the terminals', async () => {
    const source = paired({ worktrees: [headlessPsRow] })
    for (const shown of [true, false]) {
      const asked: [string, string][] = []
      const targets: RevealTarget[] = []
      const cli: string[][] = []
      const remote = createCliRemote('orca', async (_, args) => {
        cli.push(args)
        return { terminals: [{ worktreeId: source.worktreeId, executionHostId: 'local', connected: true, orphaned: false,
          ptyId: 'pty', incarnationId: 'inc', handle: 'term_1', tabId: 'agent-tab', leafId: 'leaf' }] }
      }, async (target) => { targets.push(target); return true }, async (env, session) => { asked.push([env, session]); return shown })
      assert.equal(await remote.open!(source, '', () => true), true)
      assert.deepEqual(asked, [['e-work', HEADLESS_SESSION]])
      assert.deepEqual(targets, [shown
        ? { executionHostId: 'runtime:e-work', worktreeId: source.worktreeId, tabId: `agent-session:${HEADLESS_SESSION}` }
        : { executionHostId: 'runtime:e-work', worktreeId: source.worktreeId, tabId: 'agent-tab', leafId: 'leaf' }])
      assert.equal(cli.length, shown ? 0 : 1)
    }
  })
})

describe('showing the panel', () => {
  test('goes through `orca plugin open <key> --panel focus`, which opens it without toggling', async () => {
    const calls: string[][] = []
    const remote = createCliRemote('orca', async (_cli, args) => {
      calls.push(args)
      return {}
    })
    await remote.showPanel()
    assert.deepEqual(calls, [['plugin', 'open', PANEL_PLUGIN, '--panel', 'focus']])
    assert.equal(PANEL_PLUGIN, 'local.nagne-custom')
  })
})
