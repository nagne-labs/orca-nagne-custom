// The panel <-> worker contract, declared once; panels and the worker both read it.
import type { Completion, FocusItem, FocusSnapshot } from './focus/model'

export {}

declare module 'orca' {
  interface PluginRequests {
    /** The current Focus list; `refresh` re-reads every environment first. */
    'focus.list': { input: { refresh?: boolean; progressive?: boolean; expanded?: Record<string, boolean> }; output: FocusSnapshot }
    /** Recheck a paired machine when its section is expanded. */
    'focus.refreshHost': { input: { id: string }; output: null }
    /** Shows a row's workspace in Orca, as clicking it in the sidebar does. */
    'focus.open': { input: { id: string }; output: { opened: boolean } }
    /** Clear only the completions shown when the user pressed the button. */
    'focus.markSeen': { input: { items: Completion[] }; output: FocusSnapshot }
    /** Move a retained row into Quiet without closing or switching workspaces. */
    'focus.dismissSeen': { input: { id: string; seenAt: number }; output: FocusSnapshot }
    /** Search quiet workspaces beyond the normal per-environment preview. */
    'focus.searchQuiet': { input: { query: string }; output: { items: FocusItem[]; hidden: number } }
    /** Pulls a bot out of the fold, or puts it back. */
    'focus.pin': { input: { id: string; pinned: boolean }; output: FocusSnapshot }
  }
  interface PluginPanelEvents {
    /** Posted to open panels whenever the list changes. */
    'focus.changed': FocusSnapshot
  }
}
