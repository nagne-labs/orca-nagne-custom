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
  Input,
  RelativeTime,
  Row,
  set,
  settings,
  Spinner,
  Stack,
  Text,
  update,
  type PanelContext
} from 'orca'
import { plainName, repeatsName, setEnvLabel, type BotSection, type EnvSection, type FocusItem, type FocusSnapshot, type FocusStatus } from './model'
import '../protocol'

const snapshot = atom<FocusSnapshot | null>(null)
const failure = atom<string | null>(null)
/** A short notice after pressing a row this window cannot open; it clears itself after NOTICE_MS. */
const notice = atom(false)
export const NOTICE_MS = 4000
let noticeTimer: ReturnType<typeof setTimeout> | null = null
/** A read is under way (the paired servers can take seconds): the refresh button turns. */
const refreshing = atom(false)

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
    older: (n: number) => `Quiet ${n}`,
    capped: (n: number) => `${n} more not listed`,
    nothing: 'Nothing needs you here',
    unreachable: 'Not connected',
    bots: (n: number) => `Bots ${n}`,
    otherBots: (n: number) => `Other bots ${n}`,
    rename: (name: string) => `Rename ${name}`,
    nameLabel: 'Name of this section',
    namePlaceholder: 'Empty for the default name',
    save: 'Save name',
    cancel: 'Cancel',
    pin: 'Keep on top',
    unpin: 'Stop keeping on top',
    pinHint: 'Star a bot to keep it listed outside this fold.',
    avatar: (name: string) => `${name} picture`,
    empty: 'No workspaces yet',
    emptyHint: 'Workspaces and bots of this Orca and its paired environments show up here.',
    refresh: 'Refresh',
    loading: 'Loading…',
    failed: 'Something went wrong',
    elsewhere: "Another computer's workspace can't be opened in this window yet"
  },
  ko: {
    working: '작업중',
    input: '입력 필요',
    done: '완료',
    seen: '확인함',
    idle: '비활성',
    older: (n: number) => `비활성 ${n}`,
    capped: (n: number) => `${n}개는 목록에서 뺐어요`,
    nothing: '지금 볼 작업이 없어요',
    unreachable: '연결 안 됨',
    bots: (n: number) => `봇 ${n}`,
    otherBots: (n: number) => `나머지 봇 ${n}`,
    rename: (name: string) => `${name} 이름 바꾸기`,
    nameLabel: '구역 이름',
    namePlaceholder: '비우면 기본 이름',
    save: '이름 저장',
    cancel: '취소',
    pin: '위에 고정',
    unpin: '고정 풀기',
    pinHint: '별을 누르면 그 봇은 접힘 밖에 항상 보여요.',
    avatar: (name: string) => `${name} 그림`,
    empty: '아직 워크스페이스가 없어요',
    emptyHint: '이 Orca와 페어링한 환경의 워크스페이스와 봇이 여기에 보여요.',
    refresh: '새로고침',
    loading: '불러오는 중…',
    failed: '문제가 생겼어요',
    elsewhere: '다른 기기 작업공간은 아직 이 창에서 열 수 없어요'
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

/** After a failed first read (the worker restarting under an open panel) the panel asks again. */
export const RETRY_MS = 1500
const RETRIES = 5

async function load(refresh: boolean, retries = RETRIES): Promise<void> {
  set(refreshing, true)
  try {
    const next = await plugin.request('focus.list', { refresh })
    set(snapshot, next)
    set(focused, next.focused)
    set(failure, null)
  } catch (error) {
    fail(error)
    if (retries > 0 && !stopped) setTimeout(() => void load(refresh, retries - 1), RETRY_MS)
  } finally {
    set(refreshing, false)
  }
}

let stopped = false

/** A worktree of another computer opens nowhere: no window moves, and the panel says so for a moment. */
function open(item: FocusItem): void {
  void plugin.request('focus.open', { id: item.id }).then(({ opened }) => {
    set(failure, null)
    if (opened) return
    set(notice, true)
    if (noticeTimer) clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => {
      noticeTimer = null
      set(notice, false)
    }, NOTICE_MS)
  }, fail)
}

/** Which section's name is being edited (its environment id), and the text typed so far. */
const editing = atom<string | null>(null)
const draft = atom('')

function startRename(section: EnvSection): void {
  set(draft, section.name)
  set(editing, section.id)
}

/** Writes the name into the `Environment names` setting, the same text the Settings screen edits. */
async function saveName(section: EnvSection): Promise<void> {
  const keys = section.orcaName ? [section.id, section.orcaName] : [section.id]
  try {
    const current = await settings.get('environments')
    const next = setEnvLabel(typeof current === 'string' ? current : '', keys, read(draft))
    await settings.set('environments', next)
    set(editing, null)
    await load(true, 0)
  } catch (error) {
    fail(error)
  }
}

function pin(item: FocusItem, pinned: boolean): void {
  void plugin.request('focus.pin', { id: item.id, pinned }).then((next) => set(snapshot, next), fail)
}

export function setup(ctx: PanelContext): void {
  stopped = false
  ctx.subscriptions.push({
    dispose: () => {
      stopped = true
      if (noticeTimer) clearTimeout(noticeTimer)
      noticeTimer = null
      set(notice, false)
    }
  })
  ctx.subscriptions.push(
    plugin.on('focus.changed', (next) => {
      set(snapshot, next)
      set(focused, next.focused)
      set(failure, null)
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

/** A bot with no picture shows its first letter. */
export function initialOf(name: string): string {
  return ([...plainName(name)][0] ?? '?').toUpperCase()
}

function Line({ item }: { item: FocusItem }) {
  const labels = t()
  const quiet = item.status === 'idle'
  // A bot's agent often names its own chat after the bot; say it once, in the title.
  const said = item.summary ?? item.agent
  const detail = item.bot && repeatsName(said, item.name, item.title) ? null : said
  // Two or more jobs in one workspace: one line each (three at most), so none is hidden.
  const many = item.jobs.length > 1
  const age =
    item.since > 0 ? (
      <Box shrink={false}>
        <Text muted size="xs">
          {item.jobs.length > 1 ? `×${item.jobs.length} ` : ''}
          <RelativeTime at={item.since} format="duration" muted />
        </Text>
      </Box>
    ) : null
  const title = (
    <Row gap="xs" align="center">
      {/* A working row shows Orca's own Spinner, which the host animates continuously: a state
          update or a new list redraws the row without restarting or stepping the turn. Other rows
          keep a colored dot. */}
      {item.status === 'working' ? (
        <Spinner label={labels.working} labelHidden />
      ) : (
        <Text tone={TONE[item.status]} muted={quiet} weight="semibold">
          {quiet ? '○' : '●'}
        </Text>
      )}
      {/* `xs` is still too big beside a line of text; a fixed box sizes the picture like Orca's sidebar does. */}
      {item.bot && !item.avatar ? (
        <Box width={20} height={20} shrink={false} align="center" justify="center">
          <Text muted weight="semibold" size="xs">
            {initialOf(item.name)}
          </Text>
        </Box>
      ) : null}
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
      {many
        ? item.jobs.slice(0, 3).map((job, n) => (
            <Text key={n} muted={job.state === 'working'} tone={job.state === 'working' ? undefined : 'warning'} size="xs" truncate>
              {job.state === 'working' ? '●' : '!'} {job.summary ?? job.agent ?? labels.working}
            </Text>
          ))
        : detail
          ? (
              <Text muted size="xs" truncate>
                {detail}
              </Text>
            )
          : null}
      {many && item.jobs.length > 3 ? (
        <Text muted size="xs">
          +{item.jobs.length - 3}
        </Text>
      ) : null}
    </Stack>
  )
}

/** One row: press it to open its workspace; the star on the right keeps it on top. */
function StarRow({ item }: { item: FocusItem }) {
  const labels = t()
  return (
    <Row gap="xs" align="start">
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
              <Text size="xs">⭐</Text>
            </ListItem>
          </List>
        </Box>
      ) : (
        <Box shrink={false} paddingY="xs">
          <IconButton icon="star" label={labels.pin} tooltip={labels.pin} variant="ghost" size="xs" onPress={() => pin(item, true)} />
        </Box>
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

function Environment({ section }: { section: EnvSection }) {
  const labels = t()
  const state = read(view)
  const live = tally([...section.pinned, ...section.active])
  const description = section.error ? labels.unreachable : live || undefined
  const older = section.older.length + section.olderHidden
  const olderOpen = state.older?.[section.id] ?? false
  const heading = (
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
        {section.pinned.length + section.active.length === 0 && !section.error ? (
          <Text muted size="xs">
            {labels.nothing}
          </Text>
        ) : null}
        {older > 0 ? (
          <Stack gap="xs">
            {/* Orca's Collapsible title has one fixed size, so the fold header is a pressable line of
                its smallest muted text; the rows open and close under it. */}
            <List label={labels.older(older)}>
              <ListItem onPress={() => update(view, (v) => ({ ...v, older: { ...v.older, [section.id]: !olderOpen } }))}>
                <Text muted size="xs">
                  {olderOpen ? '▾' : '▸'} {labels.older(older)}
                </Text>
              </ListItem>
            </List>
            {olderOpen ? (
              <Stack gap="xs">
                <Rows items={section.older} />
                {section.olderHidden > 0 ? (
                  <Text muted size="xs">
                    {labels.capped(section.olderHidden)}
                  </Text>
                ) : null}
              </Stack>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Collapsible>
  )
  const renaming = read(editing) === section.id
  return (
    <Stack gap="none">
      {renaming ? (
        <Row gap="xs" align="center">
          <Box grow shrink minWidth={0}>
            <Input
              label={labels.nameLabel}
              labelHidden
              value={read(draft)}
              placeholder={labels.namePlaceholder}
              maxLength={40}
              onChange={(value) => set(draft, value)}
              onSubmit={() => void saveName(section)}
            />
          </Box>
          <IconButton icon="check" label={labels.save} tooltip={labels.save} variant="ghost" size="sm" onPress={() => void saveName(section)} />
          <IconButton icon="close" label={labels.cancel} tooltip={labels.cancel} variant="ghost" size="sm" onPress={() => set(editing, null)} />
        </Row>
      ) : (
        <Row gap="xs" align="start">
          <Box grow shrink minWidth={0}>
            {heading}
          </Box>
          {/* xs: a 12 px pencil in a 24 px button, the smallest Orca draws (sm is 16 in 32); the owner asked for half. */}
          <IconButton icon="edit" label={labels.rename(section.name)} tooltip={labels.rename(section.name)} variant="ghost" size="xs" onPress={() => startRename(section)} />
        </Row>
      )}
    </Stack>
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

/** Orca draws an sm IconButton 32 px square (`icon-sm`); the refresh slot keeps that size while it spins. */
export const REFRESH_SLOT = 32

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
      {/* One 32 px slot, the size of an sm IconButton, for both states: a refresh swaps only the glyph inside
          it, so the header keeps its height and nothing below it moves. The spinner's label is for screen
          readers only; a visible "Loading…" next to it made the header shorter and the rows jump (0.7.5). */}
      <Box width={REFRESH_SLOT} height={REFRESH_SLOT} align="center" justify="center" shrink={false}>
        {read(refreshing) ? (
          <Spinner label={labels.loading} labelHidden />
        ) : (
          <IconButton icon="refresh" label={labels.refresh} variant="ghost" size="sm" onPress={() => load(true)} />
        )}
      </Box>
    </Row>
  )
  const problem = error ? (
    <Callout tone="danger" title={labels.failed}>
      {error}
    </Callout>
  ) : read(notice) ? (
    <Callout tone="neutral" icon="info">
      {labels.elsewhere}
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
    data.environments.reduce((n, s) => n + s.pinned.length + s.active.length + s.older.length + s.olderHidden + (s.error ? 1 : 0), 0)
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
        <Environment key={section.id} section={section} />
      ))}
    </Stack>
  )
}
