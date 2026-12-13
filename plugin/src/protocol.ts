// The panel <-> worker contract, declared once; panels and the worker both read it.
import type { Completion, FocusItem, FocusSnapshot } from './focus/model'

export type CloseAction = 'stop' | 'remove'
export type CloseBlock = 'expired' | 'review' | 'target' | 'checkout' | 'terminals' | 'connection' | 'missingProject'
export type CloseReply<T> = T | { blocked: CloseBlock; projectPath?: string }
export type CloseReview = {
  token: string
  machine: string
  title: string
  path: string
  count: number
  inactiveCount?: number
  /** Running terminals whose tab was closed. They are in `count` and stop with the others. */
  detachedCount?: number
  names: string[]
  checkoutBranch?: string
}
export type RemovalIssue = {
  reason: 'changes' | 'untracked' | 'sessions' | 'locked' | 'submodules' | 'pending' | 'replaced' | 'gitStart' | 'timeout'
  example?: string
}
export type CloseResult = { closed: number; total: number; uncertain: boolean; removed?: boolean; issue?: RemovalIssue }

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
    /** End follow-up for this visit. The usual idle age rule determines placement. */
    'focus.dismissSeen': { input: { id: string; seenAt: number }; output: FocusSnapshot }
    /** Only the worker knows the handles. Each confirmation consumes its own short-lived token. */
    'focus.reviewClose': { input: { id: string }; output: CloseReply<CloseReview> }
    'focus.confirmClose': { input: { token: string; action: CloseAction }; output: CloseReply<{ token: string }> }
    'focus.cancelClose': { input: { token: string }; output: null }
    'focus.executeClose': { input: { token: string }; output: CloseReply<CloseResult> }
    /** Search quiet workspaces beyond the normal per-environment preview. */
    'focus.searchQuiet': { input: { query: string }; output: { items: FocusItem[]; hidden: number } }
    /** Pin or unpin a workspace or bot without changing its activity. */
    'focus.pin': { input: { id: string; pinned: boolean }; output: FocusSnapshot }
  }
  interface PluginPanelEvents {
    /** Posted to open panels whenever the list changes. */
    'focus.changed': FocusSnapshot
  }
}
