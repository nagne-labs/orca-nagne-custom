// Sample host answers shared by panel.check.ts and the tests.
import type { FocusItem, FocusSnapshot } from './model'

const NOW = Date.now()
const min = 60_000
const day = 24 * 60 * min

function ws(id: string, name: string, project: string, state: string, unread: boolean, quietFor = 7 * min) {
  return {
    id,
    kind: 'worktree',
    name,
    project,
    projectId: `p-${project}`,
    path: `/work/${project}/${id}`,
    branch: id,
    hostId: 'local',
    status: { state, unread, terminalCount: 1, lastActivityAt: NOW - quietFor }
  }
}

function bot(id: string, name: string, state: string) {
  return { ...ws(id, name, '', state, false, 3 * 60 * min), project: null, projectId: null, kind: 'folder', path: `/Users/me/.orca/bots/${id}`, hostId: null }
}

export const busyWorkspaces = {
  truncated: false,
  workspaces: [
    ws('w1', 'Fix login redirect', 'api', 'working', false),
    ws('w2', 'Payment webhook retry', 'api', 'permission', false),
    ws('w3', 'Dark mode tokens', 'web', 'done', true),
    ws('w4', 'main', 'album', 'working', false),
    ws('w5', 'Old idle branch', 'web', 'inactive', false, 2 * day),
    ws('w6', 'main', 'web', 'inactive', false, 5 * day),
    ws('w7', 'Abandoned spike', 'api', 'inactive', false, 40 * day),
    bot('bot', '비서', 'working'),
    bot('bot-2', '감사봇', 'inactive'),
    bot('bot-3', '유튜브봇', 'inactive')
  ]
}

export const someAgents = {
  agents: [
    {
      terminalId: 't1',
      title: 'claude',
      agent: 'claude',
      state: 'working',
      stateStartedAt: NOW - 3 * min,
      task: { title: 'Make the login redirect keep the query string' }
    }
  ]
}

export const envNames = 'local = 🏠 집\norca-Work = 🏢 회사\norca-Laptop = 💻 맥북'

/**
 * The `result` of `orca worktree ps --environment <id> --json`, in the shape of a real answer
 * (Orca 1.4.304) with made-up names, paths and ids: a live shell, a quiet workspace whose agent
 * finished, a working one, a bot's home and an archived workspace.
 */
export const psResult = {
  worktrees: [
    {
      workspaceKind: 'git',
      worktreeId: '11111111-1111-4111-8111-111111111111::D:/Documents/Project/my-project',
      repoId: '11111111-1111-4111-8111-111111111111',
      hostId: 'local',
      repo: 'my-project',
      path: 'D:/Documents/Project/my-project',
      branch: 'refs/heads/main',
      isArchived: false,
      displayName: 'my-project',
      lastActivityAt: 1796882751115,
      unread: false,
      liveTerminalCount: 1,
      status: 'active',
      agents: [],
      sidebarStatus: 'active',
      environment: { id: 'e0e0e0e0', name: 'orca-Work' },
      address: { environment: 'e0e0e0e0', worktree: 'identity:wt2:local:33333333-3333-4333-8333-333333333333', line: '--environment e0e0e0e0 --worktree identity:wt2:local:33333333-3333-4333-8333-333333333333' }
    },
    {
      workspaceKind: 'git',
      worktreeId: '22222222-2222-4222-8222-222222222222::/Users/me/Documents/pixel-game',
      repoId: '22222222-2222-4222-8222-222222222222',
      hostId: 'local',
      repo: 'pixel-game',
      path: '/Users/me/Documents/pixel-game',
      branch: 'refs/heads/main',
      isArchived: false,
      displayName: 'main',
      lastActivityAt: 1796919136272,
      unread: false,
      liveTerminalCount: 0,
      status: 'inactive',
      agents: [
        {
          address: 'orca_session_id:55555555-5555-4555-8555-555555555555',
          state: 'done',
          agentType: 'claude',
          taskTitle: 'Sword trail effect, second pass',
          displayName: 'Sword trail effect, second pass',
          conversationName: 'Sword trail effect',
          stateStartedAt: 1796909424126
        }
      ],
      sidebarStatus: 'done',
      address: { environment: 'e0e0e0e0', worktree: 'identity:wt2:local:44444444-4444-4444-8444-444444444444' }
    },
    {
      workspaceKind: 'git',
      worktreeId: 'c0ffee00::D:/orca/workspaces/server-task/srv2',
      repoId: 'c0ffee00',
      repo: 'server-task',
      path: 'D:/orca/workspaces/server-task/srv2',
      branch: 'refs/heads/srv2-ocr-upgrade',
      isArchived: false,
      displayName: 'srv2-ocr-upgrade',
      lastActivityAt: 1796881222357,
      unread: false,
      liveTerminalCount: 1,
      status: 'working',
      agents: [
        { address: 'term_1', state: 'working', agentType: 'codex', taskTitle: null, displayName: null, conversationName: 'Upgrade the OCR model', stateStartedAt: 1796881000000 },
        { address: 'term_2', state: 'idle', agentType: 'claude', taskTitle: null, displayName: null, conversationName: null, stateStartedAt: 1 }
      ],
      sidebarStatus: 'working',
      address: { environment: 'e0e0e0e0', worktree: 'identity:wt2:local:5e21' }
    },
    {
      workspaceKind: 'folder-workspace',
      worktreeId: 'folder:66666666-6666-4666-8666-666666666666',
      repoId: 'folder-workspace:77777777-7777-4777-8777-777777777777',
      repo: 'Bots',
      path: '/Users/me/.orca/bots/bob-bot',
      branch: '',
      isArchived: false,
      bot: '👑 Lead bot',
      botHome: true,
      displayName: '👑 Lead bot',
      lastActivityAt: 1796919702844,
      unread: true,
      liveTerminalCount: 0,
      status: 'inactive',
      agents: [],
      address: { environment: 'e0e0e0e0', worktree: 'folder:66666666-6666-4666-8666-666666666666' }
    },
    {
      workspaceKind: 'git',
      worktreeId: 'dead::D:/old',
      repoId: 'dead',
      repo: 'old',
      path: 'D:/old',
      branch: 'refs/heads/old',
      isArchived: true,
      displayName: 'old',
      status: 'inactive',
      agents: [],
      address: { environment: 'e0e0e0e0', worktree: 'identity:wt2:local:dead' }
    }
  ],
  totalCount: 5,
  truncated: false
}

export const HEADLESS_SESSION = '99999999-9999-4999-8999-999999999999'
/**
 * A `worktree ps` row of a worker Orca runs headless (Orca 1.4.x): its agent is a structured chat
 * owned by the host, so the workspace has no terminal. Shaped like a real row; ids and names made up.
 */
export const headlessPsRow = {
  workspaceKind: 'git',
  worktreeId: '88888888-8888-4888-8888-888888888888::D:/orca/workspaces/api/fix-login',
  repoId: '88888888-8888-4888-8888-888888888888',
  hostId: 'local',
  identity: { key: 'wt2:local:88888888-8888-4888-8888-888888888888' },
  repo: 'api',
  path: 'D:/orca/workspaces/api/fix-login',
  branch: 'refs/heads/fix-login',
  isArchived: false,
  isMainWorktree: false,
  displayName: 'fix-login',
  lastActivityAt: 1797510322000,
  unread: false,
  liveTerminalCount: 0,
  hasAttachedPty: false,
  unverifiableTerminalCount: 0,
  status: 'working',
  agents: [
    {
      paneKey: `structured-agent-session-${HEADLESS_SESSION}:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
      address: `orca_session_id:${HEADLESS_SESSION}`,
      orcaSessionId: HEADLESS_SESSION,
      parentPaneKey: 'peer:peerconv_000000000000',
      state: 'working',
      agentType: 'claude',
      taskTitle: 'Fix the login redirect',
      displayName: 'Fix the login redirect',
      conversationName: 'Fix the login redirect',
      interrupted: false,
      mainAgent: { state: 'working', stateStartedAt: 1797510323054 },
      stateStartedAt: 1797510323054,
      updatedAt: 1797510639001,
      children: [],
      structuredHostOwned: true,
      subagentObservation: 'live',
      activity: { listed: true, status: 'working', unread: true, clearable: false, sortAt: 1797510323054, title: 'Fix the login redirect' }
    }
  ],
  sidebarStatus: 'working',
  terminalVerdict: 'none',
  address: { environment: 'e0e0e0e0', worktree: 'identity:wt2:local:88888888-8888-4888-8888-888888888888' }
}

function item(id: string, title: string, status: FocusItem['status'], extra: Partial<FocusItem> = {}): FocusItem {
  const [project = '', name = title] = title.includes(' · ') ? title.split(' · ') : ['', title]
  return { id, env: 'local', title, name, project, status, agent: 'claude', summary: null, jobs: [], since: NOW - 5 * min, bot: false, pinned: false, avatar: null, ...extra }
}

/** A snapshot the panel tests draw: home is busy, work is quiet, the laptop is unreachable. */
export const threeEnvironments: FocusSnapshot = {
  environments: [
    {
      id: 'local',
      name: '🏠 집',
      here: true,
      error: null,
      pinned: [],
      active: [
        item('w2', 'api · Payment webhook retry', 'input', { agent: 'codex' }),
        item('w1', 'api · Fix login redirect', 'working', { summary: 'Keep the query string' })
      ],
      older: [item('w5', 'web · Old idle branch', 'idle', { agent: null, since: NOW - 4 * day })],
      olderHidden: 2
    },
    {
      id: 'e-work',
      name: '🏢 회사',
      here: false,
      error: null,
      pinned: [],
      active: [],
      older: [item('e-work identity:wt2:local:0a56', 'my-project', 'idle', { env: 'e-work', agent: null, since: NOW - 4 * day })],
      olderHidden: 0
    },
    { id: 'e-lap', name: '💻 맥북', here: false, error: 'connection timed out', pinned: [], active: [], older: [], olderHidden: 0 }
  ],
  bots: {
    pinned: [item('bot-1', '👑 Lead bot', 'working', { bot: true, pinned: true })],
    folded: [item('bot-2', '감사봇', 'idle', { bot: true, agent: null }), item('bot-3', '유튜브봇', 'input', { bot: true })]
  },
  counts: { working: 2, input: 1, done: 0, seen: 0 },
  focused: null,
  generatedAt: NOW
}

/** Live bot chat, bot-linked project and two checkouts with the same title. */
export const botActivity: FocusSnapshot = {
  environments: [{
    id: 'local', name: 'Desktop', here: true, error: null, pinned: [], older: [], olderHidden: 0,
    active: [
      item('api-web', 'api', 'working', { botName: 'Editor', location: 'Web/api' }),
      item('api-mobile', 'api', 'done', { location: 'Mobile/api', completion: 6 }),
      item('design', 'Design', 'seen', { seenAt: NOW - min })
    ]
  }],
  bots: {
    pinned: [],
    active: [item('chat', 'Daily bot', 'working', { bot: true, summary: 'Morning report' })],
    folded: [item('idle-chat', 'Archive bot', 'idle', { bot: true })]
  },
  counts: { working: 2, input: 0, done: 1, seen: 1 },
  focused: null,
  generatedAt: NOW
}

/** A full panel for the README picture: every kind of row, on three reachable environments. */
export const showcase: FocusSnapshot = {
  environments: [
    {
      id: 'local',
      name: '🏠 집',
      here: true,
      error: null,
      pinned: [item('s5', 'web · main', 'idle', { agent: null, pinned: true, since: NOW - 3 * 60 * min })],
      active: [
        item('s1', 'api · Payment webhook retry', 'input', { agent: 'codex', summary: 'Run the migration?', since: NOW - 2 * min }),
        item('s2', 'web · Dark mode tokens', 'done', { completion: 1, summary: 'Opened a pull request', since: NOW - 4 * min }),
        item('s3', 'api · Fix login redirect', 'working', { canClose: true, summary: 'Keep the query string', since: NOW - 11 * min }),
        item('s4', 'pixel-game · main', 'working', { summary: 'Sword trail effect', since: NOW - 26 * min })
      ],
      older: [
        item('s6', 'album · Upload retries', 'idle', { agent: null, since: NOW - 3 * day }),
        item('s7', 'api · Old idle branch', 'idle', { agent: null, since: NOW - 4 * day }),
        item('s12', 'web · Legacy theme', 'idle', { agent: null, since: NOW - 9 * day })
      ],
      olderHidden: 0
    },
    {
      id: 'e-work',
      name: '🏢 회사',
      here: false,
      error: null,
      pinned: [],
      active: [
        item('s8', 'server-task · OCR upgrade', 'working', { env: 'e-work', agent: 'codex', summary: 'Upgrade the OCR model', since: NOW - 40 * min }),
        item('s9', 'my-project', 'idle', { env: 'e-work', agent: null, since: NOW - 2 * day })
      ],
      older: [item('s10', 'server-task · main', 'idle', { env: 'e-work', agent: null, since: NOW - 3 * day })],
      olderHidden: 0
    },
    {
      id: 'e-lap',
      name: '💻 맥북',
      here: false,
      error: null,
      pinned: [],
      active: [],
      older: [item('s11', 'notes · main', 'idle', { env: 'e-lap', agent: null, since: NOW - 6 * day })],
      olderHidden: 0
    }
  ],
  bots: {
    pinned: [item('sb1', '👑 Lead bot', 'working', { bot: true, pinned: true, summary: 'Morning report', since: NOW - 8 * min, avatar: 'assets/mascots/H1.webp' })],
    folded: [
      item('sb2', '비서', 'idle', { bot: true, agent: null, since: NOW - 5 * 60 * min, avatar: 'assets/mascots/P3.webp' }),
      item('sb3', '감사봇', 'idle', { bot: true, agent: null, since: NOW - 2 * day, avatar: 'assets/mascots/N1.webp' }),
      item('sb4', '유튜브봇', 'idle', { bot: true, agent: null, since: NOW - 8 * day, avatar: 'assets/mascots/L2.webp' })
    ]
  },
  counts: { working: 4, input: 1, done: 1, seen: 0 },
  focused: null,
  generatedAt: NOW
}

/** The same task list after opening its green completion. */
export const afterOpening: FocusSnapshot = {
  ...showcase,
  focused: 's2',
  counts: { ...showcase.counts, done: 0, seen: 1 },
  environments: showcase.environments.map((section) => ({
    ...section,
    active: section.active.map((task) => {
      if (task.id !== 's2') return task
      const { completion: _token, ...opened } = task
      return { ...opened, status: 'seen' as const, seenAt: NOW }
    })
  }))
}
