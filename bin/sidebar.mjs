#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { accessSync, constants, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const presets = JSON.parse(readFileSync(new URL('../sidebar.json', import.meta.url), 'utf8'))
const usage = 'Usage: node bin/sidebar.mjs home|work [--environment NAME] [--all | --repo NAME ...] [--apply]'

function connect(environment) {
  const app = process.env.ORCA_APP_PATH || '/Applications/Orca.app'
  const executable = join(app, 'Contents/MacOS/Orca')
  const client = join(app, 'Contents/Resources/app.asar.unpacked/out/cli/runtime/client.js')
  try {
    accessSync(executable, constants.X_OK)
    accessSync(client, constants.R_OK)
  } catch {
    throw new Error('Compatible Orca desktop installation not found. Set ORCA_APP_PATH if Orca is installed elsewhere.')
  }
  return (method, params = {}) => {
    const args = ['-e', `
      const [path, environment, method, params] = process.argv.slice(1)
      const { RuntimeClient } = require(path)
      const client = new RuntimeClient(undefined, undefined, null, environment || null)
      client.call(method, JSON.parse(params))
        .then(result => console.log(JSON.stringify(result)))
        .catch(error => { console.error(error.message); process.exitCode = 1 })
    `, client, environment || '', method, JSON.stringify(params)]
    const output = execFileSync(executable, args, {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const receipt = JSON.parse(output)
    if (!receipt.ok) throw new Error(receipt.error?.message || method + ' failed')
    return receipt.result
  }
}

function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      all: { type: 'boolean' },
      apply: { type: 'boolean' },
      environment: { type: 'string' },
      repo: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' }
    }
  })
  if (values.help) {
    console.log(usage)
    return
  }

  const [role] = positionals
  if (positionals.length !== 1 || !Object.hasOwn(presets, role) || (values.all && values.repo)) {
    throw new Error(usage)
  }
  const preset = presets[role]
  const rpc = connect(values.environment)
  const { groups } = rpc('projectGroup.list')
  const { repos } = rpc('repo.list')
  const matching = groups.filter(group =>
    [preset.plainName, preset.previousName, preset.name].includes(group.name))
  if (matching.length > 1) throw new Error('Multiple matching groups. Resolve the duplicate in Orca first.')

  let group = matching[0]
  const selected = values.all ? repos : [...new Set(values.repo || [])].map(name => {
    const matches = repos.filter(repo => repo.displayName === name)
    if (matches.length !== 1) throw new Error('Expected one project named ' + name)
    return matches[0]
  })
  const elsewhere = selected.filter(repo => repo.projectGroupId && repo.projectGroupId !== group?.id)
  const toMove = selected.filter(repo => !repo.projectGroupId)
  const needsStyle = !group || group.name !== preset.name ||
    group.color?.toLowerCase() !== preset.color.toLowerCase()

  console.log((values.apply ? 'Apply' : 'Preview') + ': ' + preset.name + ' (' + preset.color + ') on ' +
    (values.environment || 'local') + ', ' + toMove.length + ' project(s) to add.')
  if (elsewhere.length) console.log('Keeping ' + elsewhere.length + ' project(s) in their existing groups.')
  if (!values.apply) return

  if (!group) group = rpc('projectGroup.create', { name: preset.name }).group
  if (needsStyle) {
    group = rpc('projectGroup.update', {
      groupId: group.id,
      updates: { name: preset.name, color: preset.color }
    }).group
  }
  for (const repo of toMove) {
    rpc('projectGroup.moveProject', { repo: 'id:' + repo.id, groupId: group.id })
  }

  const saved = rpc('projectGroup.list').groups.find(item => item.id === group.id)
  const savedRepos = new Map(rpc('repo.list').repos.map(repo => [repo.id, repo]))
  if (saved?.name !== preset.name || saved.color?.toLowerCase() !== preset.color.toLowerCase() ||
    toMove.some(repo => savedRepos.get(repo.id)?.projectGroupId !== group.id)) {
    throw new Error('Orca did not confirm the saved customization.')
  }
  console.log('Verified in Orca.')
}

try {
  main()
} catch (error) {
  console.error(error.stderr?.trim() || error.message)
  process.exitCode = 1
}
