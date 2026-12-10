// Bot pictures for the Focus panel. A bot's `bot.json` names its picture as `mascot:<key>`. Panel
// images must be plugin files, and Orca's mascot art is not ours to commit, so
// `scripts/mascots.mjs` copies the mascots of the Orca on this machine into `assets/mascots/`
// (gitignored) before the plugin is installed. Anything unexpected gives no picture, never an error.
import { readFile } from 'node:fs/promises'

/** Where `scripts/mascots.mjs` puts the copies, relative to the plugin folder. */
export const MASCOT_DIR = 'assets/mascots'

export type AvatarSource = {
  /** The plugin file of the picture of the bot whose home is `botDir`; null when there is none. */
  of(botDir: string): Promise<string | null>
}

/** The plugin file a `bot.json` points at, e.g. `assets/mascots/H1.png` for `"avatar": "mascot:H1"`. */
export function pictureOf(botJson: unknown): string | null {
  const avatar = (botJson as { avatar?: unknown } | null)?.avatar
  if (typeof avatar !== 'string') return null
  const m = /^mascot:([A-Z][0-9]+)$/.exec(avatar)
  return m ? `${MASCOT_DIR}/${m[1]}.png` : null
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
