// Focus panel: one section per environment (live rows, then recent quiet rows, then a fold of
// older ones) and a bot section where only starred bots are listed. One press opens a row.
import {
  atom,
  Badge,
  Box,
  Callout,
  Collapsible,
  EmptyState,
  env,
  IconButton,
  Image,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  Stack,
  Text,
  update,
  type PanelContext
} from 'orca'
import type { BotSection, EnvSection, FocusItem, FocusSnapshot, FocusStatus } from './model'
import '../protocol'

const snapshot = atom<FocusSnapshot | null>(null)
const failure = atom<string | null>(null)
/** Which arc a working row shows; advanced only while some row is working. */
const frame = atom(0)
const SPIN = ['◐', '◓', '◑', '◒']
const SPIN_MS = 150

/** The workspace Orca shows now, for the row highlight. */
const focused = atom<string | null>(null)

/** Which folds you opened or closed by hand; anything not listed follows the default. */
type ViewState = { env: Record<string, boolean>; older?: Record<string, boolean>; bots: boolean | null }
// `older` is optional: a view saved by 0.2 has `idle` in its place, and that fold state is dropped.
const view = atom<ViewState>('focus.view', { env: {}, older: {}, bots: null }, { persist: 'plugin' })

const LABELS = {
  en: {
    working: 'Working',
    input: 'Needs you',
    done: 'Done',
    seen: 'Seen',
    idle: 'Quiet',
    older: (days: number, n: number) => (days > 0 ? `Quiet ${days}d+ ${n}` : `Quiet ${n}`),
    capped: (n: number) => `${n} more not listed`,
    nothing: 'Nothing needs you here',
    unreachable: 'Not connected',
    bots: (n: number) => `Bots ${n}`,
    otherBots: (n: number) => `Other bots ${n}`,
    pin: 'Keep on top',
    unpin: 'Stop keeping on top',
    pinHint: 'Star a bot to keep it listed outside this fold.',
    avatar: (name: string) => `${name} picture`,
    empty: 'No workspaces yet',
    emptyHint: 'Workspaces and bots of this Orca and its paired environments show up here.',
    refresh: 'Refresh',
    loading: 'Loading…',
    failed: 'Something went wrong'
  },
  ko: {
    working: '작업중',
    input: '입력 필요',
    done: '완료',
    seen: '확인함',
    idle: '비활성',
    older: (days: number, n: number) => (days > 0 ? `비활성 ${days}일+ ${n}` : `비활성 ${n}`),
    capped: (n: number) => `${n}개는 목록에서 뺐어요`,
    nothing: '지금 볼 작업이 없어요',
    unreachable: '연결 안 됨',
    bots: (n: number) => `봇 ${n}`,
    otherBots: (n: number) => `나머지 봇 ${n}`,
    pin: '위에 고정',
    unpin: '고정 풀기',
    pinHint: '별을 누르면 그 봇은 접힘 밖에 항상 보여요.',
    avatar: (name: string) => `${name} 그림`,
    empty: '아직 워크스페이스가 없어요',
    emptyHint: '이 Orca와 페어링한 환경의 워크스페이스와 봇이 여기에 보여요.',
    refresh: '새로고침',
    loading: '불러오는 중…',
    failed: '문제가 생겼어요'
  }
}

function t() {
  return env.locale.toLowerCase().startsWith('ko') ? LABELS.ko : LABELS.en
}

const TONE: Record<FocusStatus, 'accent' | 'warning' | 'success' | 'neutral'> = {
  working: 'accent',
  input: 'warning',
  done: 'success',
  seen: 'neutral',
  idle: 'neutral'
}

function fail(error: unknown): void {
  set(failure, error instanceof Error ? error.message : String(error))
}

async function load(refresh: boolean): Promise<void> {
  try {
    const next = await plugin.request('focus.list', { refresh })
    set(snapshot, next)
    set(focused, next.focused)
    set(failure, null)
  } catch (error) {
    fail(error)
  }
}

function open(item: FocusItem): void {
  void plugin.request('focus.open', { id: item.id }).then(() => set(failure, null), fail)
}

function pin(item: FocusItem, pinned: boolean): void {
  void plugin.request('focus.pin', { id: item.id, pinned }).then((next) => set(snapshot, next), fail)
}

export function setup(ctx: PanelContext): void {
  const timer = setInterval(() => {
    const data = read(snapshot)
    const busy = data?.counts.working || data?.bots.folded.some((b) => b.status === 'working')
    if (busy) update(frame, (n) => (n + 1) % SPIN.length)
  }, SPIN_MS)
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) })
  ctx.subscriptions.push(
    plugin.on('focus.changed', (next) => {
      set(snapshot, next)
      set(focused, next.focused)
    })
  )
  void load(false)
}

/** The live counts of some rows as one phrase, e.g. `입력 필요 1, 작업중 2`; empty when all are quiet. */
function tally(items: readonly FocusItem[]): string {
  const labels = t()
  const parts: string[] = []
  for (const status of ['input', 'done', 'working', 'seen'] as const) {
    const n = items.filter((i) => i.status === status).length
    if (n > 0) parts.push(`${labels[status]} ${n}`)
  }
  return parts.join(', ')
}

function Line({ item }: { item: FocusItem }) {
  const labels = t()
  const quiet = item.status === 'idle'
  const detail = item.summary ?? item.agent
  const age =
    item.since > 0 ? (
      <Box shrink={false}>
        <Text muted size="xs">
          <RelativeTime at={item.since} format="duration" muted />
        </Text>
      </Box>
    ) : null
  const title = (
    <Row gap="xs" align="center">
      {/* A working row spins like Orca's working mark. Orca's Spinner has one fixed size, so this
          is a small half-filled circle turned by a timer; other rows keep a colored dot. */}
      {item.status === 'working' ? (
        <Text tone="accent" size="xs" weight="semibold">
          {SPIN[read(frame) % SPIN.length]}
        </Text>
      ) : (
        <Text tone={TONE[item.status]} muted={quiet} weight="semibold">
          {quiet ? '○' : '●'}
        </Text>
      )}
      {/* `xs` is still too big beside a line of text; a fixed box sizes the picture like Orca's sidebar does. */}
      {item.avatar ? (
        <Box width={20} height={20} shrink={false}>
          <Image src={item.avatar} alt={labels.avatar(item.name)} size="full" fit="contain" rounded />
        </Box>
      ) : null}
      <Text
        weight={quiet ? 'regular' : 'medium'}
        muted={quiet}
        tone={item.status === 'done' || item.status === 'input' ? TONE[item.status] : undefined}
        truncate
      >
        {item.title}
      </Text>
    </Row>
  )
  if (quiet) {
    return (
      <Box direction="row" gap="sm" align="center" justify="between">
        <Box grow shrink minWidth={0}>
          {title}
        </Box>
        {age}
      </Box>
    )
  }
  // The status is said by color alone: the dot, and the title too when the row wants you
  // (green when finished, orange when it waits for you). No status word takes room in the row.
  // The age sits on the title line, as on quiet rows, so every age lines up with its title.
  return (
    <Stack gap="none">
      <Box direction="row" gap="sm" align="center" justify="between">
        <Box grow shrink minWidth={0}>
          {title}
        </Box>
        {age}
      </Box>
      {detail ? (
        <Text muted size="xs" truncate>
          {detail}
        </Text>
      ) : null}
    </Stack>
  )
}

/** One row: press it to open its workspace; the star on the right keeps it on top. */
function StarRow({ item }: { item: FocusItem }) {
  const labels = t()
  return (
    <Row gap="xs" align="center">
      <Box grow shrink minWidth={0}>
        <List label={item.title}>
          <ListItem current={item.id === read(focused)} onPress={() => open(item)}>
            <Line item={item} />
          </ListItem>
        </List>
      </Box>
      {/* Orca's buttons draw in one color whatever their tone, and a text star is tiny, so a kept row
          shows a yellow star emoji in a pressable cell; the others show the outline star icon. */}
      {item.pinned ? (
        <Box width={32} shrink={false}>
          <List label={labels.unpin}>
            <ListItem onPress={() => pin(item, false)}>
              <Text>⭐</Text>
            </ListItem>
          </List>
        </Box>
      ) : (
        <IconButton icon="star" label={labels.pin} tooltip={labels.pin} variant="ghost" size="sm" onPress={() => pin(item, true)} />
      )}
    </Row>
  )
}

function Rows({ items }: { items: readonly FocusItem[] }) {
  return (
    <Stack gap="none">
      {items.map((item) => (
        <StarRow key={item.id} item={item} />
      ))}
    </Stack>
  )
}

function Environment({ section, foldDays }: { section: EnvSection; foldDays: number }) {
  const labels = t()
  const state = read(view)
  const live = tally([...section.pinned, ...section.active])
  const description = section.error ? labels.unreachable : live || undefined
  const older = section.older.length + section.olderHidden
  return (
    <Collapsible
      title={section.name}
      description={description}
      open={state.env[section.id] ?? (!section.error && (section.here || section.pinned.length + section.active.length > 0))}
      onChange={(open) => update(view, (v) => ({ ...v, env: { ...v.env, [section.id]: open } }))}
    >
      <Stack gap="xs">
        {section.error ? (
          <Callout tone="warning" title={labels.unreachable}>
            {section.error}
          </Callout>
        ) : null}
        {section.pinned.length > 0 ? <Rows items={section.pinned} /> : null}
        {section.active.length > 0 ? <Rows items={section.active} /> : null}
        {section.recent.length > 0 ? <Rows items={section.recent} /> : null}
        {section.pinned.length + section.active.length + section.recent.length === 0 && !section.error ? (
          <Text muted size="xs">
            {labels.nothing}
          </Text>
        ) : null}
        {older > 0 ? (
          <Collapsible
            title={labels.older(foldDays, older)}
            open={state.older?.[section.id] ?? false}
            onChange={(open) => update(view, (v) => ({ ...v, older: { ...v.older, [section.id]: open } }))}
          >
            <Stack gap="xs">
              <Rows items={section.older} />
              {section.olderHidden > 0 ? (
                <Text muted size="xs">
                  {labels.capped(section.olderHidden)}
                </Text>
              ) : null}
            </Stack>
          </Collapsible>
        ) : null}
      </Stack>
    </Collapsible>
  )
}

function Bots({ bots }: { bots: BotSection }) {
  const labels = t()
  const state = read(view)
  if (bots.pinned.length + bots.folded.length === 0) return null
  return (
    <Stack gap="xs">
      {bots.pinned.map((item) => (
        <StarRow key={item.id} item={item} />
      ))}
      {bots.folded.length > 0 ? (
        <Collapsible
          title={bots.pinned.length > 0 ? labels.otherBots(bots.folded.length) : labels.bots(bots.folded.length)}
          description={tally(bots.folded) || undefined}
          open={state.bots ?? false}
          onChange={(open) => update(view, (v) => ({ ...v, bots: open }))}
        >
          <Stack gap="none">
            <Text muted size="xs">
              {labels.pinHint}
            </Text>
            {bots.folded.map((item) => (
              <StarRow key={item.id} item={item} />
            ))}
          </Stack>
        </Collapsible>
      ) : null}
    </Stack>
  )
}

export default function Panel() {
  const labels = t()
  const data = read(snapshot)
  const error = read(failure)
  const header = (
    <Row justify="between" align="center">
      <Row gap="xs">
        {data && data.counts.input > 0 ? <Badge tone="warning">{`${labels.input} ${data.counts.input}`}</Badge> : null}
        {data && data.counts.done > 0 ? <Badge tone="success">{`${labels.done} ${data.counts.done}`}</Badge> : null}
        {data && data.counts.working > 0 ? <Badge tone="accent">{`${labels.working} ${data.counts.working}`}</Badge> : null}
      </Row>
      <IconButton icon="refresh" label={labels.refresh} variant="ghost" size="sm" onPress={() => load(true)} />
    </Row>
  )
  const problem = error ? (
    <Callout tone="danger" title={labels.failed}>
      {error}
    </Callout>
  ) : null
  if (!data) {
    return (
      <Stack gap="sm">
        {header}
        {problem ?? <Text muted>{labels.loading}</Text>}
      </Stack>
    )
  }
  const rows =
    data.bots.pinned.length +
    data.bots.folded.length +
    data.environments.reduce((n, s) => n + s.pinned.length + s.active.length + s.recent.length + s.older.length + s.olderHidden + (s.error ? 1 : 0), 0)
  if (rows === 0) {
    return (
      <Stack gap="sm">
        {header}
        {problem}
        <EmptyState icon="check" title={labels.empty} description={labels.emptyHint} />
      </Stack>
    )
  }
  return (
    <Stack gap="md">
      {header}
      {problem}
      <Bots bots={data.bots} />
      {data.environments.map((section) => (
        <Environment key={section.id} section={section} foldDays={data.foldDays} />
      ))}
    </Stack>
  )
}
