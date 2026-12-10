#!/usr/bin/env node
// Copies the bot mascots of the Orca installed on this machine into assets/mascots/<key>.png, so the
// Focus panel can show each bot's picture. Panel images cannot be SVG, so macOS `sips` turns each
// SVG into a 96px PNG. Orca's art stays out of git (assets/mascots is ignored);
// run this before `orca plugin update local.nagne-custom`, and again after Orca updates.
//   node scripts/mascots.mjs            # macOS, Orca in /Applications
//   ORCA_APP_PATH=/path/to/Orca.app node scripts/mascots.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = process.env.ORCA_APP_PATH ?? '/Applications/Orca.app'
const assets = join(app, 'Contents/Resources/app.asar.unpacked/out/renderer/assets')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'mascots')

const module = readdirSync(assets).find((f) => /^BotAvatar-[\w-]+\.js$/.test(f))
if (!module) {
  console.error(`No BotAvatar module in ${assets}; is ORCA_APP_PATH right?`)
  process.exit(1)
}
const mascots = [...readFileSync(join(assets, module), 'utf8').matchAll(/\b([A-Z][0-9]+):new URL\(`([^`/]+\.svg)`/g)]
if (mascots.length === 0) {
  console.error(`Found ${module} but no mascots in it; Orca may have changed how it lists them.`)
  process.exit(1)
}
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
for (const [, key, file] of mascots) {
  execFileSync('sips', ['-s', 'format', 'png', '-Z', '96', join(assets, file), '--out', join(out, `${key}.png`)], { stdio: 'ignore' })
}
console.log(`Copied ${mascots.length} mascots to ${out}`)
