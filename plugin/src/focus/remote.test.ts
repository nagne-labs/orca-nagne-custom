import { assert, describe, test } from 'orca/testing'
import { psResult } from './fixtures'
import { desktopClientPath, type RevealTarget } from './desktop'
import { liveStatus, summaryOf } from './model'
import { createCliRemote, localActivityFromPs, PANEL_PLUGIN, remoteId, resolveCli, selectorOf, sourcesFromPs } from './remote'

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
  test('on macOS it is the one inside the app this worker runs in', () => {
    assert.equal(
      resolveCli('/Applications/Orca.app/Contents/Frameworks/Orca Helper.app/Contents/MacOS/Orca Helper', 'darwin'),
      '/Applications/Orca.app/Contents/Resources/bin/orca'
    )
  })

  test('on Windows it is orca.exe in resources\\bin next to Orca.exe', () => {
    assert.equal(
      resolveCli('C:\\Users\\me\\AppData\\Local\\Programs\\orca\\Orca.exe', 'win32'),
      'C:\\Users\\me\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe'
    )
    assert.equal(resolveCli('C:/Program Files/Orca/Orca.exe', 'win32'), 'C:/Program Files/Orca\\resources\\bin\\orca.exe')
  })

  test('elsewhere, or when the runtime is not an .exe, it is `orca` on PATH', () => {
    assert.equal(resolveCli('C:\\tools\\node', 'win32'), 'orca')
    assert.equal(resolveCli('/usr/bin/node', 'darwin'), 'orca')
    assert.equal(resolveCli('/usr/bin/node', 'linux'), 'orca')
  })
})

describe('paired workspace navigation', () => {
  const source = sourcesFromPs('work / pc', psResult)[2]!
  const worktreeId = source.worktreeId!

  test('the desktop client comes from the running macOS or Windows app', () => {
    const client = 'app.asar.unpacked/out/cli/runtime/client.js'
    assert.equal(desktopClientPath('/Applications/Orca.app/Contents/MacOS/Orca', 'darwin'),
      '/Applications/Orca.app/Contents/Resources/' + client)
    assert.equal(desktopClientPath('C:\\Program Files\\Orca\\Orca.exe', 'win32'),
      'C:/Program Files/Orca/resources/' + client)
    assert.equal(desktopClientPath('C:\\bin\\node.exe', 'win32'), null)
    assert.equal(desktopClientPath('/usr/bin/node', 'darwin'), null)
  })

  test('uses the current agent pane over an unrelated shell and skips orphaned panes', async () => {
    const calls: RevealTarget[] = []
    const remote = createCliRemote('default', async (cli, args) => {
      assert.equal(cli, 'custom CLI')
      assert.deepEqual(args, ['terminal', 'list', '--environment', source.env, '--worktree', 'identity:wt2:local:5e21'])
      return { terminals: [
        { worktreeId, handle: 'term_1', tabId: 'orphan', orphaned: true },
        { worktreeId, handle: 'term_2', tabId: 'other', connected: true },
        { worktreeId, handle: 'term_1', tabId: 'agent', leafId: 'split', connected: true }
      ] }
    }, async (target) => { calls.push(target); return true })
    assert.equal(await remote.open!(source, 'custom CLI', () => true), true)
    assert.deepEqual(calls, [{ executionHostId: 'runtime:work%20%2F%20pc', worktreeId, tabId: 'agent', leafId: 'split' }])
  })

  test('an empty inventory requests just the workspace and honors a desktop refusal', async () => {
    const calls: RevealTarget[] = []
    const remote = createCliRemote('orca', async () => ({ terminals: [] }), async (target) => {
      calls.push(target)
      return false
    })
    assert.equal(await remote.open!(source, '', () => true), false)
    assert.deepEqual(calls, [{ executionHostId: 'runtime:work%20%2F%20pc', worktreeId, tabId: 'focus:workspace-only' }])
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
