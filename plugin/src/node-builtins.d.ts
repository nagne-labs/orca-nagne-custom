// The worker runs in Node, but this plugin installs no packages, so `@types/node` is not here.
// These are the few Node built-ins the worker uses (src/focus/remote.ts, avatar.ts), typed by hand.
declare module 'node:crypto' {
  export function randomUUID(): string
}

declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: { timeout?: number; maxBuffer?: number; windowsHide?: boolean },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): unknown
}

declare module 'node:module' {
  export function createRequire(filename: string): (path: string) => unknown
}

declare module 'node:os' {
  export function hostname(): string
}

declare module 'node:fs/promises' {
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
}

declare const process: { readonly execPath: string; readonly platform: string; readonly env: Record<string, string | undefined> }
