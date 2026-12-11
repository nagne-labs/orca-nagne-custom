import { assert, describe, test } from 'orca/testing'
import { psResult } from './fixtures'
import { liveStatus, summaryOf } from './model'
import { createCliRemote, PANEL_PLUGIN, remoteId, resolveCli, selectorOf, sourcesFromPs } from './remote'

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

describe('a bot of a paired server', () => {
  test('lists its chats and opens the one called Home with --focus; no Home chat opens nothing', async () => {
    const calls: string[][] = []
    const answers: Record<string, unknown> = { chats: { chats: [{ id: 'c-9', title: 'task' }, { id: 'c-1', title: 'Home' }] } }
    const remote = createCliRemote('orca', async (_cli, args) => {
      calls.push(args)
      return args[2] === 'open' ? {} : answers.chats
    })
    assert.equal(await remote.openBot('e-1', '👑 Bob-bot'), true)
    assert.deepEqual(calls, [
      ['bot', 'chats', '--bot', '👑 Bob-bot', '--environment', 'e-1'],
      ['bot', 'chats', 'open', 'c-1', '--bot', '👑 Bob-bot', '--environment', 'e-1', '--focus']
    ])
    answers.chats = { chats: [{ id: 'c-9', title: 'task' }] }
    calls.length = 0
    assert.equal(await remote.openBot('e-1', 'x'), false)
    assert.equal(calls.length, 1)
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
