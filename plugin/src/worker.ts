// The plugin's one worker. Each customization registers itself here; add the next one beside Focus.
import type { OrcaWorkerApi } from 'orca/worker'
import { createAvatars } from './focus/avatar'
import { desktopClientPath, readDesktopActivity } from './focus/desktop'
import { createCliRemote } from './focus/remote'
import { activateFocus } from './focus/worker'

const features: { dispose(): void }[] = []

export default function activate(orca: OrcaWorkerApi): void {
  const activity = desktopClientPath(process.execPath, process.platform) ? readDesktopActivity : undefined
  features.push(activateFocus(orca, { remote: createCliRemote(), avatars: createAvatars(), activity }))
}

export function deactivate(): void {
  for (const feature of features.splice(0)) feature.dispose()
}
