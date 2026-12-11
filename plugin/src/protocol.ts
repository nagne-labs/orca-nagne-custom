// The panel <-> worker contract, declared once; panels and the worker both read it.
import type { FocusSnapshot } from './focus/model'

export {}

declare module 'orca' {
  interface PluginRequests {
    /** The current Focus list; `refresh` re-reads every environment first. */
    'focus.list': { input: { refresh?: boolean }; output: FocusSnapshot }
    /** Shows a row's workspace in Orca, as clicking it in the sidebar does. */
    'focus.open': { input: { id: string }; output: { opened: boolean } }
    /** Pulls a bot out of the fold, or puts it back. */
    'focus.pin': { input: { id: string; pinned: boolean }; output: FocusSnapshot }
  }
  interface PluginPanelEvents {
    /** Posted to open panels whenever the list changes. */
    'focus.changed': FocusSnapshot
  }
}
