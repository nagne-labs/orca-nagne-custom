import { readFile } from 'node:fs/promises'
import { assert, test } from 'orca/testing'

/** The panel runs in a browser frame: nothing it imports, however deep, may use a Node built-in. */
async function nodeImportsReachedFrom(file: string, seen = new Set<string>()): Promise<string[]> {
  if (seen.has(file)) return []
  seen.add(file)
  const source = await readFile(file, 'utf8')
  const found: string[] = []
  for (const m of source.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g)) {
    const target = m[1] ?? m[2]!
    if (target.startsWith('node:')) found.push(`${file} -> ${target}`)
    else if (target.startsWith('.') && !target.endsWith('protocol')) {
      const dir = file.slice(0, Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1)
      for (const ext of ['.ts', '.tsx']) {
        try {
          found.push(...(await nodeImportsReachedFrom(`${dir}${target}${ext}`, seen)))
          break
        } catch {
          /* try the next extension */
        }
      }
    }
  }
  return found
}

test('the panel does not import a Node built-in, directly or through another file', async () => {
  const hits = [
    ...await nodeImportsReachedFrom('src/focus/panel.tsx'),
    ...await nodeImportsReachedFrom('src/focus/frame.ts')
  ]
  assert.deepEqual(hits, [])
})
