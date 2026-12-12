// `orca plugin check` renders the panel once per scenario with the real worker on a stand-in host.
// Paired environments are off here: they are read through the Orca CLI, which a check must not run.
import { defineCheck } from 'orca/testing'
import { afterOpening, botActivity, busyWorkspaces, envNames, showcase, someAgents, threeEnvironments } from './fixtures'

const results = { 'workspace.list': busyWorkspaces, 'agents.list': someAgents, 'project.list': { projects: [], truncated: false } }

export default defineCheck({
  empty: {
    results: { ...results, 'workspace.list': { workspaces: [], truncated: false }, 'agents.list': { agents: [] } },
    settings: { pairedEnvironments: false }
  },
  busy: { results, settings: { pairedEnvironments: false, environments: envNames } },
  // What the worker answers with paired environments on, drawn without running the worker's read.
  environments: { requests: { 'focus.list': () => threeEnvironments }, settings: { pairedEnvironments: false } },
  retained: { requests: { 'focus.list': () => afterOpening }, settings: { pairedEnvironments: false } },
  bots: { requests: { 'focus.list': () => botActivity }, settings: { pairedEnvironments: false } },
  // The README picture: a full panel with the bot fold and the home section's older rows opened.
  showcase: {
    requests: { 'focus.list': () => showcase },
    settings: { pairedEnvironments: false },
    persisted: { plugin: { 'focus.view': { env: {}, older: { local: true }, bots: true } } }
  },
  unfolded: {
    results,
    settings: { pairedEnvironments: false, environments: envNames },
    persisted: { plugin: { 'focus.view': { env: {}, older: { local: true }, bots: true } } }
  }
})
