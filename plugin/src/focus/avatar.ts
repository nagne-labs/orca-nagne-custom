// Bot pictures for the Focus panel. Panel images must be plugin files, so Orca's bot mascots are
// committed in `assets/mascots/<code>.webp` (copied unchanged from stablyai/orca, `src/shared/bot-mascots`,
// MIT License, Copyright (c) 2026 Lovecast Inc.; see assets/mascots/LICENSE). A bot on this machine names
// its mascot in `bot.json` (`mascot:<code>`); a bot of a paired server cannot be read, so its mascot
// comes from a name -> code table (setting `Bot mascots`). Anything unknown gives no picture, never an error.
import { readFile } from 'node:fs/promises'
import { plainName } from './model'

/** Where `scripts/mascots.mjs` puts the copies, relative to the plugin folder. */
export const MASCOT_DIR = 'assets/mascots'

/** Orca's mascots: a letter and a digit. */
const CODE = /^[A-Z][0-9]+$/

export type AvatarSource = {
  /** The plugin file of the picture of the bot whose home is `botDir`; null when there is none. */
  of(botDir: string): Promise<string | null>
}

/** The plugin file a `bot.json` points at, e.g. `assets/mascots/H1.png` for `"avatar": "mascot:H1"`. */
export function pictureOf(botJson: unknown): string | null {
  const avatar = (botJson as { avatar?: unknown } | null)?.avatar
  if (typeof avatar !== 'string') return null
  const m = /^mascot:([A-Z][0-9]+)$/.exec(avatar)
  return m ? mascotFile(m[1]!) : null
}

export function mascotFile(code: string): string | null {
  return CODE.test(code) ? `${MASCOT_DIR}/${code}.webp` : null
}

/** The table shown in Settings until it is changed: the owner's six bots and their mascots. */
export const DEFAULT_MASCOTS = '👑 Bob-bot = H1\n감사봇 = N1\n유튜브봇 = L2\n야귀봇 = K2\n비서 = P3\nX봇 = H1'

/** `bot name = H1` per line (`mascot:H1` also works); a name matches whatever its emoji or punctuation. */
export function parseMascots(text: string): Map<string, string> {
  const table = new Map<string, string>()
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    const eq = line.indexOf('=')
    if (!line || line.startsWith('#') || eq <= 0) continue
    const name = plainName(line.slice(0, eq))
    const code = line.slice(eq + 1).trim().replace(/^mascot:/, '')
    if (name && mascotFile(code)) table.set(name, code)
  }
  return table
}

/** The picture the table gives a bot of this name, else null. */
export function mascotByName(table: ReadonlyMap<string, string>, name: string): string | null {
  const code = table.get(plainName(name))
  return code ? mascotFile(code) : null
}

export function createAvatars(): AvatarSource {
  return {
    async of(botDir) {
      try {
        return pictureOf(JSON.parse(await readFile(`${botDir}/bot.json`, 'utf8')))
      } catch {
        return null
      }
    }
  }
}
