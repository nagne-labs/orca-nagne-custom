// The HTML panel uses the same TSX functions as the component tests. Only this file
// touches the DOM. Orca supplies the bridge, TSX transpilation, locale and theme.
import type { OrcaFrameApi } from 'orca/frame'
import type { JsonValue } from 'orca/host'
import type { PanelContext } from 'orca'

const bridge: OrcaFrameApi = window.orca
export const { plugin, settings } = bridge
export const env = { get locale() { return bridge.locale || 'en' } }

type Atom<T> = { value: T; key?: string }
const persisted: Atom<unknown>[] = []
let schedule = () => {}
export function atom<T>(value: T, initial?: T): Atom<T> {
  if (arguments.length === 1) return { value }
  const entry = { key: String(value), value: initial! }
  persisted.push(entry)
  return entry
}
export function read<T>(entry: Atom<T>): T { return entry.value }
export function set<T>(entry: Atom<T>, value: T): void {
  if (Object.is(entry.value, value)) return
  entry.value = value
  if (entry.key) void bridge.storage.set(entry.key, value as JsonValue).catch(console.error)
  schedule()
}
export function update<T>(entry: Atom<T>, change: (before: T) => T): void { set(entry, change(entry.value)) }

const paths: Record<string, string> = {
  close: 'M6 6L18 18M6 18L18 6', remove: 'M5 12H19', check: 'M4 12L9 17L20 6',
  expand: 'M5 9L12 16L19 9', collapse: 'M5 15L12 8L19 15',
  next: 'M9 5L16 12L9 19', edit: 'M4 16L16 4L20 8L8 20L3 21ZM14 6L18 10',
  search: 'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21',
  refresh: 'M20 4V10H14M4 20V14H10M20 10A8 8 0 0 0 5 8M4 14A8 8 0 0 0 19 16',
  star: 'M12 2L15 8.6L22 9.3L16.8 14.3L18.2 21.3L12 17.8L5.8 21.3L7.2 14.3L2 9.3L9 8.6Z'
}
function icon(name: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name] ?? '')
  svg.append(path)
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('data-icon', name)
  return svg
}

export const Stack = 'Stack', Row = 'Row', Box = 'Box', List = 'List', Text = 'Text', Badge = 'Badge'
export const Button = 'Button', IconButton = 'IconButton', ListItem = 'ListItem', Image = 'Image'
export const Input = 'Input', Select = 'Select', Spinner = 'Spinner', RelativeTime = 'RelativeTime'
export const Collapsible = 'Collapsible', Callout = 'Callout', EmptyState = 'EmptyState'
type Props = {
  children?: unknown; label?: string; title?: string; description?: string; icon?: string; tooltip?: string
  width?: number | string; height?: number; grow?: boolean; shrink?: boolean; align?: string; justify?: string
  direction?: string; gap?: string; wrap?: boolean; size?: string; variant?: string; muted?: boolean
  weight?: string; tone?: string; truncate?: boolean; current?: boolean; disabled?: boolean; open?: boolean
  value?: string; type?: string; maxLength?: number; placeholder?: string; options?: { value: string; label: string }[]
  at?: number; src?: string; alt?: string; onPress?: () => void; onChange?: (value: string | boolean) => void
  onSubmit?: (value: string) => void
}
function append(parent: HTMLElement, content: unknown) {
  if (Array.isArray(content)) content.forEach((child) => append(parent, child))
  else if (content instanceof Node) parent.append(content)
  else if (typeof content === 'string' || typeof content === 'number') parent.append(String(content))
}
function age(at: number) {
  const seconds = Math.floor(Math.max(0, Date.now() - at) / 1000)
  return seconds < 60 ? seconds + 's' : seconds < 3600 ? Math.floor(seconds / 60) + 'm'
    : seconds < 86400 ? Math.floor(seconds / 3600) + 'h' : Math.floor(seconds / 86400) + 'd'
}

export function jsx(kind: string | ((p: Props) => HTMLElement | null), p: Props): HTMLElement | null {
  if (typeof kind === 'function') return kind(p)
  const action = kind === IconButton || kind === Button || kind === ListItem
  const el = document.createElement(action ? 'button' : kind === Input ? 'input' : kind === Select ? 'select'
    : kind === Image ? 'img' : kind === RelativeTime ? 'time' : kind === Text ? 'span' : 'div')
  el.className = kind
  if (p.label) el.setAttribute('aria-label', p.label)
  if (p.tooltip || (kind === IconButton && p.label)) el.title = p.tooltip || p.label || ''
  if (p.tone || p.muted) el.dataset.tone = p.muted ? 'muted' : p.tone
  if (p.size) el.dataset.size = p.size
  if (p.weight) el.dataset.weight = p.weight
  if (p.truncate) el.classList.add('truncate')
  if (p.current) el.setAttribute('aria-current', 'true')
  if (kind === Stack || kind === Box || kind === Row) {
    el.style.flexDirection = p.direction || (kind === Row ? 'row' : 'column')
    el.style.alignItems = p.align || 'stretch'
    el.style.justifyContent = p.justify || 'start'
    el.dataset.gap = p.gap || 'none'
    if (p.wrap) el.style.flexWrap = 'wrap'
    if (p.width) el.style.width = typeof p.width === 'number' ? p.width + 'px' : p.width
    if (p.height) el.style.height = p.height + 'px'
    if (p.grow) el.style.flex = '1 1 0%'
    if (p.shrink === false) el.style.flexShrink = '0'
    if (p.direction === 'row' && p.width === '100%') el.classList.add('workspace')
  }
  if (el instanceof HTMLButtonElement) {
    if (p.icon) el.append(icon(p.icon))
    if (p.variant) el.dataset.variant = p.variant
    el.disabled = !!p.disabled
    el.onclick = () => p.onPress?.()
  }
  if (el instanceof HTMLInputElement) {
    el.type = p.type ?? 'text'
    el.maxLength = p.maxLength ?? 120
    el.placeholder = p.placeholder ?? ''
    el.value = p.value ?? ''
    // Handlers read the live node: a repaint patches it with these handlers and drops `el`.
    el.oninput = (e) => p.onChange?.((e.currentTarget as HTMLInputElement).value)
    el.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) p.onSubmit?.((e.currentTarget as HTMLInputElement).value) }
  }
  if (el instanceof HTMLSelectElement) {
    for (const option of p.options ?? []) el.add(new Option(option.label, option.value))
    el.value = p.value ?? ''
    el.onchange = (e) => p.onChange?.((e.currentTarget as HTMLSelectElement).value)
  }
  if (el instanceof HTMLImageElement) {
    if (/^assets\/mascots\/[A-Z][0-9]+\.webp$/.test(p.src ?? '')) el.src = '../../' + p.src
    el.alt = p.alt ?? ''
  }
  if (kind === Spinner) el.setAttribute('role', 'status')
  if (kind === RelativeTime && p.at) {
    el.dataset.at = String(p.at)
    el.textContent = age(p.at)
    el.title = new Date(p.at).toLocaleString(env.locale)
  }
  if (kind === Collapsible) {
    const toggle = document.createElement('button')
    toggle.setAttribute('aria-expanded', String(p.open))
    toggle.append(p.title ?? '', icon(p.open ? 'expand' : 'next'))
    toggle.onclick = () => p.onChange?.(!p.open)
    el.append(toggle)
    if (p.description) el.append(jsx(Text, { muted: true, size: 'xs', children: p.description })!)
    if (!p.open) return el
  }
  if (kind === Callout || kind === EmptyState) {
    const title = document.createElement('strong')
    title.textContent = p.title ?? ''
    el.append(title)
    if (p.description) el.append(p.description)
    if (kind === Callout) el.setAttribute('role', p.tone === 'success' ? 'status' : 'alert')
  }
  if (kind === Text && p.children === '⭐') el.append(icon('star'))
  else if (kind === Text && p.children === '✓') el.append(icon('check'))
  else append(el, p.children)
  if (kind === Text && p.truncate) el.title = el.textContent ?? ''
  if (kind === List && p.label) el.querySelector('button')?.setAttribute('aria-label', p.label)
  return el
}
export const jsxs = jsx

/**
 * Patch `from` in place to match `to`. A focused input stays the same node, so an IME composition
 * (Hangul) and its caret survive every repaint, and scroll and hover need no restoring.
 */
function morph(from: Node, to: Node): void {
  if (from.nodeType !== to.nodeType || from.nodeName !== to.nodeName) { from.parentNode!.replaceChild(to, from); return }
  if (!(from instanceof Element) || !(to instanceof Element)) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue
    return
  }
  for (const { name } of Array.from(from.attributes)) if (!to.hasAttribute(name)) from.removeAttribute(name)
  for (const { name, value } of Array.from(to.attributes)) if (from.getAttribute(name) !== value) from.setAttribute(name, value)
  if (from instanceof HTMLElement && to instanceof HTMLElement) {
    from.onclick = to.onclick; from.oninput = to.oninput; from.onkeydown = to.onkeydown; from.onchange = to.onchange
  }
  const kids = Array.from(to.childNodes)
  kids.forEach((kid, i) => { const old = from.childNodes[i]; if (old) morph(old, kid); else from.append(kid) })
  while (from.childNodes.length > kids.length) from.lastChild!.remove()
  // Properties after children: a select's value needs its options. Never rewrite the field being typed in.
  if (from instanceof HTMLInputElement && to instanceof HTMLInputElement) {
    if (from !== document.activeElement && from.value !== to.value) from.value = to.value
    from.disabled = to.disabled
  } else if (from instanceof HTMLSelectElement && to instanceof HTMLSelectElement) {
    if (from.value !== to.value) from.value = to.value
  } else if (from instanceof HTMLButtonElement && to instanceof HTMLButtonElement) from.disabled = to.disabled
}

export async function mount(panel: () => unknown, setup: (ctx: Pick<PanelContext, 'subscriptions'>) => void) {
  const root = document.getElementById('focus')!
  const subscriptions: { dispose(): void }[] = []
  let pending = false
  let listScroll: number | undefined
  await Promise.all(persisted.map(async (entry) => {
    const saved = await bridge.storage.get(entry.key!).catch(() => null)
    if (saved && typeof saved === 'object' && 'env' in saved) entry.value = saved
  }))
  const paint = () => {
    pending = false
    const current = document.activeElement
    const keyboardButton = current instanceof HTMLButtonElement && current.matches(':focus-visible')
    const field = current instanceof HTMLInputElement || current instanceof HTMLSelectElement
    const name = current && (current.getAttribute('aria-label') ?? current.textContent)
    let scroll = window.scrollY
    const tree = panel()
    if (!(tree instanceof HTMLElement)) return
    // Only the list has the search/clear control. Keep its scroll position across both confirmations.
    const list = (el: HTMLElement) => !!el.querySelector('.IconButton[data-variant="ghost"]')
    if (list(root) && !list(tree)) { listScroll = scroll; scroll = 0 }
    if (listScroll !== undefined && list(tree)) { scroll = listScroll; listScroll = undefined }
    if (root.firstChild) morph(root.firstChild, tree)
    else root.append(tree)
    // Patching keeps focus on the same node. Follow the name if that node was rebuilt or, for a row
    // button, now shows another row because the list reordered.
    const label = (e: Element) => e.getAttribute('aria-label') ?? e.textContent
    if ((field || keyboardButton) && (!current.isConnected || (keyboardButton && label(current) !== name))) {
      Array.from(root.querySelectorAll<HTMLElement>(field ? 'input,select' : 'button'))
        .find((e) => label(e) === name)?.focus({ preventScroll: true })
    }
    window.scrollTo(0, scroll)
  }
  schedule = () => {
    if (!pending) { pending = true; queueMicrotask(paint) }
  }
  // Update only the on-screen age labels. No worker calls or panel rerenders.
  const ages = setInterval(() => {
    if (!document.hidden) root.querySelectorAll('time').forEach((el) => { el.textContent = age(Number(el.dataset.at)) })
  }, 60_000)
  addEventListener('pagehide', () => {
    schedule = () => {}
    clearInterval(ages)
    subscriptions.forEach((s) => s.dispose())
  }, { once: true })
  setup({ subscriptions })
  paint()
}
