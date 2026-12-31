import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import { afterOpening, botActivity, showcase, threeEnvironments } from './fixtures'
import type { Completion, FocusSnapshot } from './model'
import * as panelModule from './panel'

let panel: TestPanel | undefined
afterEach(() => panel?.unmount())

function hostWith(snapshot: FocusSnapshot, log: { opened: string[]; pins: [string, boolean][] } = { opened: [], pins: [] }) {
  return mockHost({
    requests: {
      'focus.list': () => snapshot,
      'focus.refreshHost': () => null,
      'focus.open': ({ id }) => {
        log.opened.push(id)
        return { opened: true }
      },
      'focus.pin': ({ id, pinned }) => {
        log.pins.push([id, pinned])
        return snapshot
      }
    }
  })
}

type Node = { type: string; props?: Record<string, unknown>; children?: (Node | string)[] }

/** Whether the fold with this title is drawn open, read from the drawn tree. */
function isOpen(title: string): unknown {
  const walk = (node: Node | string): Node | undefined => {
    if (typeof node === 'string') return undefined
    if (node.type === 'Collapsible' && node.props?.title === title) return node
    for (const child of node.children ?? []) {
      const hit = walk(child)
      if (hit) return hit
    }
    return undefined
  }
  const fold = walk(panel!.tree() as Node)
  assert.ok(fold, `no fold titled ${title}`)
  return fold.props?.open
}
const fold = (title: string) => ({ type: 'Collapsible', label: title })
const searchButton = { type: 'IconButton', label: 'Search and filter' }
const searchBox = { type: 'Input', label: 'Search and filter' }
const filter = { type: 'Select', label: 'Filter by status' }

test('search combines project and task words with status, and closing restores the same folds', async () => {
  panel = await mount(panelModule, { host: hostWith(showcase), locale: 'en' })
  await panel.toggle(fold('🏠 집'))
  await panel.press(searchButton)
  await panel.type(searchBox, 'API  query')
  assert.ok(panel.find({ text: 'api · Fix login redirect' }))
  assert.equal(panel.find({ text: 'api · Payment webhook retry' }), null)
  await panel.select(filter, 'done')
  assert.equal(panel.find({ type: 'EmptyState' })?.props.title, 'No matches')
  await panel.type(searchBox, '', { replace: true })
  assert.ok(panel.find({ text: 'web · Dark mode tokens' }))
  await panel.select(filter, 'input')
  assert.ok(panel.find({ text: 'api · Payment webhook retry' }))
  assert.equal(panel.find({ text: 'web · Dark mode tokens' }), null)
  await panel.select(filter, 'working')
  assert.ok(panel.find({ text: 'server-task · OCR upgrade' }))
  await panel.press({ type: 'IconButton', label: 'Close search and clear filters' })
  assert.equal(isOpen('🏠 집'), false)
  assert.equal(isOpen('Other bots 3'), false)
  assert.deepEqual(panel.warnings, [])
  assert.deepEqual(panel.errors, [])
})

test('Korean search finds quiet projects and folded bots, and keeps the filter on worker updates', async () => {
  panel = await mount(panelModule, { host: hostWith(showcase), locale: 'ko' })
  await panel.press({ type: 'IconButton', label: '검색 및 필터' })
  await panel.type({ type: 'Input' }, '감사')
  assert.ok(panel.find({ text: '감사봇' }))
  await panel.select({ type: 'Select' }, 'idle')
  await panel.type({ type: 'Input' }, 'notes', { replace: true })
  assert.ok(panel.find({ text: 'notes · main' }))
  await panel.post('focus.changed', { ...showcase, environments: showcase.environments.slice(0, 2) })
  assert.ok(panel.find({ type: 'EmptyState' }))
  assert.equal(panel.find({ type: 'Select' })?.props.value, 'idle')
  assert.equal(panel.find({ type: 'Input' })?.props.value, 'notes')
  assert.deepEqual(panel.errors, [])
})

test('only visible completions are acknowledged, including an explicitly searched folded bot', async () => {
  const marked: Completion[][] = []
  const other = { ...showcase.bots.folded[0]!, status: 'done' as const, completion: 2 }
  const data = { ...showcase, bots: { ...showcase.bots, folded: [other] } }
  const host = mockHost({ requests: {
    'focus.list': () => data,
    'focus.markSeen': ({ items }) => {
      marked.push(items)
      return { ...showcase, bots: { pinned: [], folded: [] } }
    }
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  const button = { type: 'Button', text: 'Mark 1 as seen' }
  assert.ok(panel.find(button))
  await panel.toggle(fold('🏠 집'))
  assert.equal(panel.find(button), null)
  await panel.press(searchButton)
  await panel.select(filter, 'done')
  assert.ok(panel.find({ type: 'Button', text: 'Mark 2 as seen' }))
  await panel.type(searchBox, '비서')
  await panel.press(button)
  assert.deepEqual(marked, [[{ id: other.id, token: 2 }]])
  assert.ok(panel.find({ type: 'EmptyState' }))
  assert.equal(panel.find(button), null)
  assert.deepEqual(panel.errors, [])
})

test('clearing a recent follow-up removes the gray dot and keeps the workspace listed', async () => {
  const opened: string[] = []
  const dismissed: unknown[] = []
  const row = afterOpening.environments[0]!.active[1]!
  const host = mockHost({ requests: {
    'focus.list': () => showcase,
    'focus.open': ({ id }) => { opened.push(id); return { opened: true } },
    'focus.dismissSeen': (request) => {
      dismissed.push(request)
      return { ...afterOpening, environments: afterOpening.environments.map((section) => ({
        ...section, active: section.active.map((item) => item.id === request.id ? { ...item, status: 'idle' as const } : item)
      })) }
    }
  } })
  panel = await mount(panelModule, { host, locale: 'ko' })
  const button = { role: 'button', text: /Dark mode tokens/ }
  assert.equal(panel.find({ type: 'Text', text: '✓' })?.props.tone, 'success')
  await panel.press(button)
  await panel.post('focus.changed', afterOpening)
  assert.equal(panel.find({ type: 'Text', text: '✓' }), null)
  assert.ok(panel.findAll({ type: 'Text', text: '●' }).some((dot) => dot.props.muted && dot.props.tone === 'neutral'))
  assert.equal(panel.find({ type: 'Text', text: row.title })?.props.tone, undefined)
  assert.equal(panel.find({ type: 'Button', text: '완료 1개 확인' }), null)
  await panel.press(button)
  const clear = { type: 'IconButton', label: `${row.title} 이어가기 표시 지우기` }
  await panel.press(clear)
  assert.deepEqual(dismissed, [{ id: row.id, seenAt: row.seenAt }])
  assert.deepEqual(opened, [row.id, row.id])
  assert.equal(panel.find({ type: 'Text', text: row.title })?.props.muted, true)
  assert.equal(panel.find(clear), null)
  assert.deepEqual(panel.errors, [])
})

test('a failed bulk action leaves the list available for another attempt', async () => {
  const host = mockHost({ requests: {
    'focus.list': () => showcase,
    'focus.markSeen': () => { throw new Error('Could not save changes') }
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  await panel.press({ type: 'Button', text: 'Mark 1 as seen' })
  assert.ok(panel.find({ text: /Could not save changes/ }))
  assert.ok(panel.find({ text: 'web · Dark mode tokens' }))
  assert.ok(!panel.find({ type: 'Button' })?.props.disabled)
})

test('× first reviews the machine and path, then needs two explicit confirmations, either can cancel', async () => {
  const calls: string[] = []
  const host = mockHost({ requests: {
    'focus.list': () => showcase,
    'focus.reviewClose': ({ id }) => {
      calls.push(id)
      return { token: 'first', machine: 'Work', title: 'api', path: '/work/api', count: 2, names: ['Build', 'Tests'], detachedCount: 1 }
    },
    'focus.cancelClose': ({ token }) => { calls.push('cancel-' + token); return null },
    'focus.confirmClose': ({ token }) => { calls.push(token); return { token: 'second' } },
    'focus.executeClose': ({ token }) => { calls.push(token); return { total: 2, closed: 2, uncertain: false } }
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  const close = { type: 'IconButton', label: 'Close api · Fix login redirect…' }
  const cancel = { type: 'Button', text: 'Cancel' }
  const next = { type: 'Button', text: 'Stop terminals only…' }
  const stop = { type: 'Button', text: 'Stop 2 terminals' }
  await panel.press(close)
  assert.ok(panel.find({ text: 'Work · api' }))
  assert.ok(panel.find({ text: '/work/api' }))
  assert.ok(panel.find({ text: 'Includes 1 running terminal with no open tab.' }))
  assert.equal(panel.find(stop), null)
  await panel.press(cancel)
  await panel.press(close)
  await panel.press(next)
  assert.ok(panel.find(stop))
  await panel.press(cancel)
  assert.deepEqual(calls, ['s3', 'cancel-first', 's3', 'first', 'cancel-second'])
  await panel.press(close)
  await panel.press(next)
  await panel.press(stop)
  assert.deepEqual(calls.slice(-3), ['s3', 'first', 'second'])
  assert.ok(panel.find({ type: 'Callout', label: '2 of 2 terminals stopped' }) || panel.find({ type: 'Callout' })?.props.title === '2 of 2 terminals stopped')
  assert.equal(panel.find({ type: 'Button', text: 'Back to Focus' }), null)
  assert.ok(panel.find(close))
  assert.deepEqual(panel.errors, [])
})

test('an idle checkout can be removed only through the dedicated second confirmation', async () => {
  const calls: string[] = []
  const home = showcase.environments[0]!
  const row = { ...home.active[2]!, status: 'idle' as const }
  const host = mockHost({ requests: {
    'focus.list': () => ({ ...showcase, environments: [{ ...home, active: [row] }] }),
    'focus.reviewClose': () => ({ token: 'first', machine: 'Work', title: 'api', path: '/work/api',
      count: 0, names: [], inactiveCount: 1, checkoutBranch: 'topic' }),
    'focus.confirmClose': ({ action }) => { calls.push(action); return { token: 'second' } },
    'focus.executeClose': ({ token }) => { calls.push(token); return { removed: true, total: 0, closed: 0, uncertain: false } }
  } })
  panel = await mount(panelModule, { host, locale: 'ko' })
  await panel.press({ type: 'IconButton', label: `${row.title} 작업공간 닫기…` })
  assert.equal(panel.find({ type: 'Button', text: '터미널만 종료…' }), null)
  assert.ok(panel.find({ text: /실행이 끝난 탭 1개/ }))
  assert.equal(panel.find({ type: 'Button', text: '체크아웃 폴더 삭제' }), null)
  await panel.press({ type: 'Button', text: '작업공간 삭제…' })
  assert.deepEqual(calls, ['remove'])
  assert.ok(panel.find({ text: '/work/api' }))
  await panel.press({ type: 'Button', text: '체크아웃 폴더 삭제' })
  assert.deepEqual(calls, ['remove', 'second'])
  assert.equal(panel.find({ type: 'Callout' })?.props.title, '작업공간 삭제 완료')
  assert.ok(panel.find({ type: 'IconButton', label: '검색 및 필터' }))
  assert.equal(panel.find({ type: 'Button', text: '목록으로' }), null)
})

test('a blocked checkout names the workspace and Git item without guessing a session failure', async () => {
  const host = mockHost({ requests: {
    'focus.list': () => showcase,
    'focus.reviewClose': () => ({ token: 'first', machine: 'Work', title: 'api', path: '/work/api',
      count: 0, names: [], checkoutBranch: 'topic' }),
    'focus.confirmClose': () => ({ token: 'second' }),
    'focus.executeClose': () => ({ removed: false, total: 0, closed: 0, uncertain: true,
      issue: { reason: 'untracked', example: 'node_modules' } })
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  await panel.press({ type: 'IconButton', label: 'Close api · Fix login redirect…' })
  await panel.press({ type: 'Button', text: 'Remove workspace…' })
  await panel.press({ type: 'Button', text: 'Delete checkout folder' })
  assert.equal(panel.find({ type: 'Callout' })?.props.title, 'Work · api')
  assert.ok(panel.find({ text: /Untracked files or links blocked removal.*node_modules/ }))
  assert.equal(panel.find({ text: /active sessions/ }), null)
  assert.ok(panel.find({ type: 'IconButton', label: 'Dismiss notice' }))
})

test('a missing project points to the old root and does not present a delete button', async () => {
  const host = mockHost({ requests: {
    'focus.list': () => showcase,
    'focus.reviewClose': () => ({ blocked: 'missingProject' as const, projectPath: 'D:/old/client' })
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  await panel.press({ type: 'IconButton', label: 'Close api · Fix login redirect…' })
  assert.ok(panel.find({ text: /registered project folder is missing.*D:\/old\/client/ }))
  assert.equal(panel.find({ type: 'Button', text: 'Remove workspace…' }), null)
  assert.ok(panel.find({ type: 'IconButton', label: 'Dismiss notice' }))
})

test('a changed terminal inventory and an expired review give different next steps', async () => {
  let attempts = 0
  const host = mockHost({ requests: {
    'focus.list': () => showcase,
    'focus.reviewClose': () => !attempts++ ? { blocked: 'terminals' as const } :
      { token: 'first', machine: 'Work', title: 'api', path: '/work/api', count: 1, names: [] },
    'focus.confirmClose': () => ({ blocked: 'expired' as const })
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  const close = { type: 'IconButton', label: 'Close api · Fix login redirect…' }
  await panel.press(close)
  assert.ok(panel.find({ text: /Check the workspace tabs/ }))
  await panel.press(close)
  await panel.press({ type: 'Button', text: 'Stop terminals only…' })
  assert.ok(panel.find({ text: /60-second review expired/ }))
  assert.equal(panel.find({ text: /Check the workspace tabs/ }), null)
})

test('a failed review and a partial stop leave the list usable with a dismissible warning', async () => {
  let attempts = 0
  const host = mockHost({ requests: {
    'focus.list': () => showcase,
    'focus.reviewClose': () => {
      if (!attempts++) throw new Error('changed')
      return { token: 'one', machine: 'Work', title: 'api', path: '/work/api', count: 2, names: ['Build', 'Tests'] }
    },
    'focus.confirmClose': () => ({ token: 'two' }),
    'focus.executeClose': () => ({ total: 2, closed: 1, uncertain: true })
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  const close = { type: 'IconButton', label: 'Close api · Fix login redirect…' }
  await panel.press(close)
  assert.equal(panel.find({ type: 'Callout' })?.props.title, 'Request interrupted')
  await panel.press(close)
  await panel.press({ type: 'Button', text: 'Stop terminals only…' })
  await panel.press({ type: 'Button', text: 'Stop 2 terminals' })
  assert.equal(panel.find({ type: 'Callout' })?.props.title, '1 of 2 terminals stopped')
  assert.ok(panel.find(close))
  await panel.press({ type: 'IconButton', label: 'Dismiss notice' })
  assert.equal(panel.find({ type: 'Callout' }), null)
})

test('a linked project gives its idle bot a spinner and appears in the working filter', async () => {
  const bot = { ...botActivity.bots.folded[0]!, title: 'Editor', name: 'Editor',
    linked: [{ title: 'Project name', status: 'working' as const, since: Date.now() }] }
  const data = { ...botActivity, bots: { pinned: [bot], active: [], folded: [] } }
  panel = await mount(panelModule, { host: hostWith(data), locale: 'en' })
  assert.equal(panel.findAll({ type: 'Spinner' }).length, 2)
  assert.ok(panel.find({ type: 'Text', text: 'Project name' }))
  await panel.press(searchButton)
  await panel.select(filter, 'working')
  assert.ok(panel.find({ type: 'Text', text: 'Editor' }))
  await panel.select(filter, 'idle')
  assert.equal(panel.find({ type: 'Text', text: 'Editor' }), null)
})

test('quiet overflow matches are shown only for the matching query and filter', async () => {
  const extra = { ...threeEnvironments.environments[0]!.older[0]!, title: 'api · Earlier task', id: 'earlier' }
  const host = mockHost({ requests: {
    'focus.list': () => threeEnvironments,
    'focus.searchQuiet': ({ query }) => ({ items: query === 'Earlier' ? [extra] : [], hidden: 0 })
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  await panel.press(searchButton)
  await panel.type(searchBox, 'Earlier')
  assert.ok(panel.find({ text: extra.title }))
  await panel.select(filter, 'working')
  assert.equal(panel.find({ text: extra.title }), null)
  assert.deepEqual(panel.errors, [])
})

test('lists each environment; a busy one is open, quiet and unreachable ones are closed', async () => {
  const log = { opened: [] as string[], pins: [] as [string, boolean][] }
  panel = await mount(panelModule, { host: hostWith(threeEnvironments, log), locale: 'en' })
  assert.equal(isOpen('🏠 집'), true)
  assert.equal(isOpen('🏢 회사'), false)
  assert.equal(isOpen('💻 맥북'), false)
  assert.ok(panel.find({ text: /Keep the query string/ }))
  await panel.press({ role: 'button', text: /Payment webhook retry/ })
  assert.deepEqual(log.opened, ['w2'])
  assert.deepEqual(panel.errors, [])
  assert.deepEqual(panel.refusals, [])
  assert.deepEqual(panel.warnings, [])
})

test('quiet rows 3 days or older sit in a closed fold that remembers being opened', async () => {
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'en' })
  assert.equal(panel.find({ text: 'web · Old idle branch' }), null)
  assert.equal(panel.find({ type: 'Button', text: /Quiet 3 · 3d\+\s+Show/ })?.props.icon, 'expand')
  await panel.press({ role: 'button', text: /Quiet 3/ })
  assert.equal(panel.find({ type: 'Button', text: /Quiet 3 · 3d\+\s+Hide/ })?.props.icon, 'collapse')
  assert.ok(panel.find({ text: 'web · Old idle branch' }))
  assert.ok(panel.find({ text: '2 more not listed' }))
  assert.deepEqual(panel.persisted.plugin['focus.view'], { env: {}, older: { local: true }, bots: null })
})

test('a recent idle workspace stays above the fold and opening Quiet shows only older rows', async () => {
  panel = await mount(panelModule, { host: hostWith(showcase), locale: 'en' })
  assert.ok(panel.find({ text: 'my-project' }))
  assert.equal(panel.find({ text: 'server-task · main' }), null)
  await panel.press({ role: 'button', text: /Quiet 1 · 3d\+/ })
  assert.ok(panel.find({ text: 'server-task · main' }))
  assert.equal(panel.findAll({ type: 'Text', text: 'my-project' }).length, 1)
})

test('a fold state saved by the previous version still draws', async () => {
  const persisted = { plugin: { 'focus.view': { env: { local: true }, idle: { local: true }, bots: true } } }
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'en', persisted })
  assert.equal(panel.find({ text: 'web · Old idle branch' }), null)
  assert.deepEqual(panel.errors, [])
})

test('a bot with a picture shows it beside its name', async () => {
  const pic = 'assets/mascots/H1.png'
  const bots = { pinned: [{ ...threeEnvironments.bots.pinned[0]!, avatar: pic }], folded: threeEnvironments.bots.folded }
  panel = await mount(panelModule, { host: hostWith({ ...threeEnvironments, bots }), locale: 'en' })
  const images = panel.findAll({ type: 'Image' })
  assert.deepEqual(images.map((i) => i.props.src), [pic])
  assert.deepEqual(panel.warnings, [])
})

test('expanding a paired host requests its activity, closing it and opening home do not', async () => {
  const reads: string[] = []
  const host = mockHost({ requests: {
    'focus.list': () => threeEnvironments,
    'focus.refreshHost': ({ id }) => { reads.push(id); return null }
  } })
  panel = await mount(panelModule, { host, locale: 'en' })
  await panel.toggle(fold('🏢 회사'))
  await panel.toggle(fold('🏢 회사'))
  await panel.toggle(fold('🏠 집'))
  await panel.toggle(fold('🏠 집'))
  assert.deepEqual(reads, ['e-work'])
  assert.deepEqual(panel.errors, [])
})

test('closing an environment by hand sticks', async () => {
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'en' })
  await panel.toggle(fold('🏠 집'))
  assert.equal(isOpen('🏠 집'), false)
  assert.deepEqual((panel.persisted.plugin['focus.view'] as { env: unknown }).env, { local: false })
})

test('pinned bots are listed, the rest fold, and the buttons move a bot across', async () => {
  const log = { opened: [] as string[], pins: [] as [string, boolean][] }
  panel = await mount(panelModule, { host: hostWith(threeEnvironments, log), locale: 'en' })
  assert.equal(isOpen('Other bots 2'), false)
  // Only the kept bot shows the filled yellow star; the others show the outline star button.
  assert.equal(panel.findAll({ type: 'Text', text: '⭐' }).length, 1)
  assert.equal(panel.findAll({ type: 'IconButton', label: 'Keep on top' }).length, 2) // the two rows of the open home section
  await panel.press(panel.findAll({ type: 'ListItem', text: '⭐' })[0]!)
  await panel.toggle(fold('Other bots 2'))
  assert.ok(panel.find({ text: '감사봇' }))
  // The fold lists 감사봇, then 유튜브봇.
  await panel.press(panel.findAll({ type: 'IconButton', label: 'Keep on top' })[1]!)
  assert.deepEqual(log.pins, [['bot-1', false], ['bot-3', true]])
  assert.deepEqual(panel.errors, [])
})

test('one fold hides every bot, keeps their counts and drops them from Mark as seen', async () => {
  const lead = { ...threeEnvironments.bots.pinned[0]!, status: 'done' as const, completion: 7 }
  const data = { ...threeEnvironments, bots: { ...threeEnvironments.bots, pinned: [lead] } }
  panel = await mount(panelModule, { host: hostWith(data), locale: 'en' })
  assert.equal(isOpen('Bots 3'), true)
  assert.ok(panel.find({ type: 'Button', text: 'Mark 1 as seen' }))
  await panel.toggle(fold('Bots 3'))
  assert.equal(isOpen('Bots 3'), false)
  const folded = panel.findAll({ type: 'Collapsible' }).find((e) => e.props.title === 'Bots 3')
  assert.match(String(folded?.props.description), /Done 1/)
  assert.equal(panel.find({ type: 'Button', text: /as seen/ }), null)
  assert.equal((panel.persisted.plugin['focus.view'] as { allBots?: boolean }).allBots, false)
  assert.deepEqual(panel.errors, [])
})

test('completion check and running spinners share a fixed 16px slot with the seen dot', async () => {
  panel = await mount(panelModule, { host: hostWith(botActivity), locale: 'en' })
  const slots = nodes().filter(({ node }) => node.type === 'Box' && node.props?.width === 16 && node.props.height === 16)
  // The tree includes the idle bot inside the closed fold.
  assert.equal(slots.length, 5)
  assert.ok(slots.every(({ node }) => !node.props?.border && !node.props?.background))
  assert.equal(panel.find({ type: 'Text', text: '✓' })?.props.tone, 'success')
  assert.equal(slots.filter(({ node }) => (node.children?.[0] as Node)?.type === 'Spinner').length, 2)
  assert.equal(panel.find({ type: 'Text', text: '●' })?.props.muted, true)
})

test('active bots stay above the fold and linked workspaces can be found by bot and path', async () => {
  const log = { opened: [] as string[], pins: [] as [string, boolean][] }
  panel = await mount(panelModule, { host: hostWith(botActivity, log), locale: 'en' })
  assert.equal(isOpen('Other bots 1'), false)
  assert.ok(panel.find({ text: 'Morning report' }))
  await panel.press({ role: 'button', text: /Daily bot/ })
  await panel.press(searchButton)
  await panel.type(searchBox, 'editor web/api')
  assert.ok(panel.find({ text: 'Web/api' }))
  assert.equal(panel.find({ text: 'Mobile/api' }), null)
  await panel.press({ role: 'button', text: /Editor · api/ })
  assert.deepEqual(log.opened, ['chat', 'api-web'])
})

test('a row shows a colored mark and title without a status word', async () => {
  const done = { ...threeEnvironments.environments[0]!.active[1]!, id: 'w9', title: 'web · Dark mode tokens', status: 'done' as const }
  const snapshot = { ...threeEnvironments, environments: [{ ...threeEnvironments.environments[0]!, active: [...threeEnvironments.environments[0]!.active, done] }] }
  panel = await mount(panelModule, { host: hostWith(snapshot), locale: 'en' })
  for (const word of ['Done', 'Needs you', 'Working']) assert.deepEqual(panel.findAll({ type: 'Text', text: word }), [], word)
  const tone = (title: string) => panel!.find({ type: 'Text', text: title })?.props.tone
  assert.equal(tone('web · Dark mode tokens'), 'success')
  assert.equal(tone('api · Payment webhook retry'), 'warning')
  assert.equal(tone('api · Fix login redirect'), undefined)
})

test('a working row shows Orca\'s own Spinner; rows in other states do not', async () => {
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'en' })
  // Home is open: one working row (Fix login redirect) and one that needs you; the starred bot works too.
  assert.equal(panel.findAll({ type: 'Spinner' }).length, 2)
})

test('the row of the workspace Orca shows now is highlighted', async () => {
  panel = await mount(panelModule, { host: hostWith({ ...threeEnvironments, focused: 'w1' }), locale: 'en' })
  const current = panel.findAll({ type: 'ListItem' }).filter((e) => e.props.current === true)
  assert.equal(current.length, 1)
  assert.match(current[0]!.text, /Fix login redirect/)
  await panel.post('focus.changed', { ...threeEnvironments, focused: 'w2' })
  const moved = panel.findAll({ type: 'ListItem' }).filter((e) => e.props.current === true)
  assert.deepEqual(moved.map((e) => /Payment webhook/.test(e.text)), [true])
})

test('an unreachable environment says why when opened', async () => {
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'en' })
  await panel.toggle(fold('💻 맥북'))
  assert.ok(panel.find({ text: /connection timed out/ }))
})

test('says so when there is nothing at all, and updates when the worker posts', async () => {
  const empty: FocusSnapshot = { environments: [], bots: { pinned: [], folded: [] }, counts: { working: 0, input: 0, done: 0, seen: 0 }, focused: null, generatedAt: 1 }
  panel = await mount(panelModule, { host: hostWith(empty), locale: 'en' })
  assert.ok(panel.find({ type: 'EmptyState' }))
  await panel.post('focus.changed', threeEnvironments)
  assert.ok(panel.find({ text: 'api · Fix login redirect' }))
})

/** The worker restarting under an open panel (a restart, an update, an idle recycle) fails its request. */
function restartingWorker(failures: number) {
  let calls = 0
  return mockHost({
    requests: {
      'focus.list': () => {
        calls += 1
        if (calls <= failures) throw new Error('[plugin:local.nagne-custom] worker disconnected before responding')
        return threeEnvironments
      }
    }
  })
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

test('a read that fails while the worker restarts is asked again, and the error goes away', async () => {
  panel = await mount(panelModule, { host: restartingWorker(1), locale: 'en' })
  assert.ok(panel.find({ text: /worker disconnected before responding/ }))
  await sleep(panelModule.RETRY_MS + 300)
  await panel.post('focus.noop', null)
  assert.equal(panel!.find({ text: /worker disconnected before responding/ }), null)
  assert.ok(panel.find({ text: 'api · Fix login redirect' }))
})

test('the error also goes away when the restarted worker posts its list', async () => {
  panel = await mount(panelModule, { host: restartingWorker(99), locale: 'en' })
  assert.ok(panel.find({ text: /worker disconnected before responding/ }))
  await panel.post('focus.changed', threeEnvironments)
  assert.equal(panel!.find({ text: /worker disconnected before responding/ }), null)
})

test('the spinner is not turned by a timer: a worker update leaves the same rows spinning', async () => {
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'en' })
  const before = panel.findAll({ type: 'Spinner' }).length
  await panel.post('focus.changed', { ...threeEnvironments, generatedAt: threeEnvironments.generatedAt + 1 })
  assert.equal(panel.findAll({ type: 'Spinner' }).length, before)
  assert.equal(panel.findAll({ type: 'Text', text: /^[◐◓◑◒]$/ }).length, 0)
})

function renaming(settings: Record<string, string> = {}) {
  return mockHost({ requests: { 'focus.list': () => threeEnvironments }, settings })
}
const pencil = (name: string) => ({ type: 'IconButton', label: `Rename ${name}` })
const stored = () => panel!.host.data().settings.environments

test('renaming a section writes its line into the Environment names setting', async () => {
  panel = await mount(panelModule, { host: renaming(), locale: 'en' })
  await panel.press(pencil('🏠 집'))
  await panel.type({ type: 'Input' }, '🏢 회사', { replace: true, submit: true })
  assert.equal(stored(), 'local = 🏢 회사')
  assert.equal(panel.find({ type: 'Input' }), null)
})

test('a rename keeps the other names, comments and the order', async () => {
  const text = '# my names\nlocal = 🏠 집\ne-work = 🏢 회사'
  panel = await mount(panelModule, { host: renaming({ environments: text }), locale: 'en' })
  await panel.press(pencil('🏢 회사'))
  await panel.type({ type: 'Input' }, '💻 MBP', { replace: true, submit: true })
  assert.equal(stored(), '# my names\nlocal = 🏠 집\ne-work = 💻 MBP')
})

test('an empty name removes the line, so the default name comes back', async () => {
  panel = await mount(panelModule, { host: renaming({ environments: 'local = 🏠 집\ne-work = 🏢 회사' }), locale: 'en' })
  await panel.press(pencil('🏠 집'))
  await panel.type({ type: 'Input' }, '', { replace: true, submit: true })
  assert.equal(stored(), 'e-work = 🏢 회사')
})

test('cancelling writes nothing', async () => {
  panel = await mount(panelModule, { host: renaming({ environments: 'local = 🏠 집' }), locale: 'en' })
  await panel.press(pencil('🏠 집'))
  await panel.type({ type: 'Input' }, 'x')
  await panel.press({ type: 'IconButton', label: 'Cancel' })
  assert.equal(stored(), 'local = 🏠 집')
  assert.equal(panel.find({ type: 'Input' }), null)
})

test('a bot whose chat is named after it shows its name once; other rows keep their summary', async () => {
  const lead = threeEnvironments.bots.pinned[0]!
  const bots = { pinned: [{ ...lead, name: '👑 Bob-bot', title: '👑 Bob-bot', summary: 'Bob-bot' }], folded: [] }
  panel = await mount(panelModule, { host: hostWith({ ...threeEnvironments, bots }), locale: 'en' })
  assert.equal(panel.findAll({ text: /Bob-bot/ }).length, 1)
  assert.ok(panel.find({ text: 'Keep the query string' }))
})

test('the star is the small size, and sits at the top of its row beside the age', async () => {
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'en' })
  const stars = panel.findAll({ type: 'IconButton', label: 'Keep on top' })
  assert.ok(stars.length > 0)
  assert.ok(stars.every((s) => s.props.size === 'xs'))
})

test('projects and bots reserve the same time, dismiss and star columns in every state', async () => {
  panel = await mount(panelModule, { host: hostWith(afterOpening), locale: 'en' })
  await panel.toggle(fold('Other bots 3'))
  await panel.press({ role: 'button', text: /Quiet 3/ })
  const tree = nodes()
  const rows = tree.filter(({ node }) => node.type === 'Box' && node.props?.direction === 'row' && node.props.width === '100%')
  assert.ok(rows.length >= 10)
  assert.ok(panel.find({ type: 'Text', text: '⭐' }))
  assert.ok(panel.find({ type: 'IconButton', label: 'Keep on top' }))
  assert.ok(tree.some(({ node }) => node.type === 'IconButton' && node.props?.icon === 'close'))
  for (const { node } of rows) {
    const [content, dismiss, star] = node.children as Node[]
    assert.equal(content?.props?.grow, true)
    assert.equal(content?.props?.minWidth, 0)
    assert.equal(dismiss?.props?.width, 24)
    assert.equal(star?.props?.width, 32)
    for (const cell of [dismiss, star]) {
      assert.equal(cell?.props?.height, 32)
      assert.equal(cell?.props?.shrink, false)
      assert.equal(cell?.props?.align, 'center')
    }
  }
  const ages = tree.filter(({ node }) => node.type === 'RelativeTime')
  assert.ok(ages.length > 1)
  assert.ok(ages.every(({ parent }) => parent?.props?.width === 44 && parent.props.align === 'end' && parent.props.shrink === false))
  const home = tree.find(({ node }) => node.type === 'Collapsible' && node.props?.title === '🏠 집')
  assert.equal(home?.node.children?.length ?? 0, 0)
})

test('Quiet is an outlined Korean action and tells the user how to collapse it again', async () => {
  panel = await mount(panelModule, { host: hostWith(threeEnvironments), locale: 'ko' })
  const header = panel.find({ type: 'Button', text: /Quiet 3 · 3일 이상\s+펼치기/ })
  assert.ok(header)
  assert.equal(header.props.variant, 'outline')
  await panel.press(header)
  await panel.press({ type: 'Button', text: /접기/ })
  assert.equal(panel.find({ text: 'web · Old idle branch' }), null)
})

test('a bot with a mascot shows the picture; one without shows its initial', async () => {
  const lead = threeEnvironments.bots.pinned[0]!
  const bots = {
    pinned: [{ ...lead, name: '👑 Bob-bot', title: '👑 Bob-bot', avatar: 'assets/mascots/H1.webp' }],
    folded: [{ ...lead, id: 'nb', name: '새봇', title: '새봇', avatar: null, pinned: false }]
  }
  panel = await mount(panelModule, { host: hostWith({ ...threeEnvironments, bots }), locale: 'en' })
  assert.deepEqual(panel.findAll({ type: 'Image' }).map((i) => i.props.src), ['assets/mascots/H1.webp'])
  assert.equal(panelModule.initialOf('새봇'), '새')
  assert.equal(panelModule.initialOf('👑 Bob-bot'), 'B')
  assert.equal(panelModule.initialOf('x봇'), 'X')
  assert.equal(panelModule.initialOf('👑'), '?')
})

test('a workspace with two jobs shows both, and how many', async () => {
  const base = threeEnvironments.environments[0]!.active[1]!
  const jobs = [
    { agent: 'claude', summary: 'Fix the login bug', state: 'working' as const, since: 1 },
    { agent: 'codex', summary: 'Write the tests', state: 'working' as const, since: 2 }
  ]
  const env = { ...threeEnvironments.environments[0]!, active: [{ ...base, jobs }] }
  panel = await mount(panelModule, { host: hostWith({ ...threeEnvironments, environments: [env, ...threeEnvironments.environments.slice(1)] }), locale: 'en' })
  assert.ok(panel.find({ text: /Fix the login bug/ }))
  assert.ok(panel.find({ text: /Write the tests/ }))
  assert.ok(panel.find({ text: /×2/ }))
})

/** Every node of the drawn tree with its parent, in drawing order. */
function nodes(): { node: Node; parent: Node | undefined }[] {
  const out: { node: Node; parent: Node | undefined }[] = []
  const walk = (node: Node | string, parent: Node | undefined) => {
    if (typeof node === 'string') return
    out.push({ node, parent })
    for (const child of node.children ?? []) walk(child, node)
  }
  walk(panel!.tree() as Node, undefined)
  return out
}

/** The box around the refresh button or its spinner, with what it holds. */
function refreshSlot(): { props: Record<string, unknown> | undefined; holds: string; labelHidden: unknown } {
  const hit = nodes().find(
    ({ node }) => (node.type === 'IconButton' && node.props?.label === 'Refresh') || node.type === 'Spinner'
  )
  assert.ok(hit, 'no refresh button or spinner drawn')
  return { props: hit.parent?.props, holds: hit.node.type, labelHidden: hit.node.props?.labelHidden }
}

/** The text and kind of every row and heading below the header, in drawing order. */
function body(): string[] {
  return nodes()
    .filter(({ node }) => node.type !== 'Spinner' && node.type !== 'IconButton')
    .map(({ node }) => `${node.type}:${(node.children ?? []).filter((c) => typeof c === 'string').join('')}:${String(node.props?.title ?? '')}`)
}

test('a refresh keeps the rows and the header size; only the button glyph turns', async () => {
  let calls = 0
  const host = mockHost({
    requests: {
      'focus.list': async () => {
        calls += 1
        if (calls > 1) await sleep(400)
        return threeEnvironments
      }
    }
  })
  panel = await mount(panelModule, { host, locale: 'en' })
  const before = refreshSlot()
  const rowsBefore = body()
  assert.equal(before.holds, 'IconButton')
  assert.equal(before.props?.width, panelModule.REFRESH_SLOT)
  assert.equal(before.props?.height, panelModule.REFRESH_SLOT)
  assert.ok(panel.find({ text: /Keep the query string/ }))

  const pressing = panel.press({ type: 'IconButton', label: 'Refresh' })
  await sleep(100)
  const during = refreshSlot()
  // The spinner sits in the same 32 px slot, with no visible "Loading…" beside it.
  assert.equal(during.holds, 'Spinner')
  assert.deepEqual(during.props, before.props)
  assert.equal(during.labelHidden, true)
  assert.equal(panel.find({ text: /Loading/ }), null)
  // The rows stay drawn, the same and in the same order, while the read is under way.
  assert.ok(panel.find({ text: /Keep the query string/ }))
  assert.deepEqual(body(), rowsBefore)

  await pressing
  await sleep(500)
  await panel.post('focus.noop', null)
  const after = refreshSlot()
  assert.equal(after.holds, 'IconButton')
  assert.deepEqual(after.props, before.props)
  assert.deepEqual(body(), rowsBefore)
})

test('a bot row of a paired server is pressable and asks the worker to open it', async () => {
  const base = threeEnvironments.environments[0]!.active[1]!
  const bot = { ...base, id: 'e-home folder:1', title: '👑 Home bot', name: 'Home bot', bot: true }
  const env = { ...threeEnvironments.environments[0]!, active: [bot, base] }
  const log = { opened: [] as string[], pins: [] as [string, boolean][] }
  panel = await mount(panelModule, { host: hostWith({ ...threeEnvironments, environments: [env, ...threeEnvironments.environments.slice(1)] }, log), locale: 'en' })
  await panel.press({ role: 'button', text: /Home bot/ })
  assert.deepEqual(log.opened, ['e-home folder:1'])
})

for (const locale of ['ko', 'en']) test(`paired clicks send their full row id and explain a failed switch (${locale})`, async () => {
  const work = threeEnvironments.environments[1]!
  const row = { ...work.older[0]!, status: 'working' as const }
  const snapshot = { ...threeEnvironments, environments: threeEnvironments.environments.map((s) => (s === work ? { ...work, active: [row], older: [] } : s)) }
  const opened: string[] = []
  const host = mockHost({
    requests: {
      'focus.list': () => snapshot,
      'focus.open': ({ id }) => {
        opened.push(id)
        return { opened: opened.length === 1 }
      },
      'focus.pin': () => snapshot
    }
  })
  panel = await mount(panelModule, { host, locale })
  await panel.press({ role: 'button', text: /my-project/ })
  assert.deepEqual(opened, ['e-work identity:wt2:local:0a56'])
  assert.equal(panel.find({ type: 'Callout' }), null)
  await panel.press({ role: 'button', text: /my-project/ })
  assert.ok(panel.find({ type: 'Callout', text: locale === 'ko' ? /새로고침/ : /Refresh Focus/ }))
  assert.deepEqual(panel.errors, [])
  assert.deepEqual(panel.warnings, [])
})
