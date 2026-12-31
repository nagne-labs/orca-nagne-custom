// Focus panel: one section per environment (live rows, then recent quiet rows, then a fold of
// older ones) and a bot section with pinned and active bots. One press opens a row.
import {
  atom,
  Badge,
  Box,
  Button,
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
  Select,
  set,
  settings,
  Spinner,
  Stack,
  Text,
  update,
  type OrcaNode,
  type PanelContext
} from 'orca'
import {
  allItems, matchesQuery, plainName, QUIET_DAYS, repeatsName, setEnvLabel,
  type BotSection, type Completion, type EnvSection, type FocusItem, type FocusSnapshot, type FocusStatus
} from './model'
import { closeNotice, closeScreen, resetClose, reviewClose } from './close-panel'
import '../protocol'

const snapshot = atom<FocusSnapshot | null>(null)
const failure = atom<string | null>(null)
/** A read is under way (the paired servers can take seconds): the refresh button turns. */
const refreshing = atom(false)
const searching = atom(false)
const query = atom('')
const statusFilter = atom<FocusStatus | 'all'>('all')
const marking = atom(false)
const overflow = atom<{ items: FocusItem[]; hidden: number } | null>(null)
let lookup = 0

/** The workspace Orca shows now, for the row highlight. */
const focused = atom<string | null>(null)

/** Which folds you opened or closed by hand; anything not listed follows the default. */
type ViewState = { env: Record<string, boolean>; older?: Record<string, boolean>; bots: boolean | null; allBots?: boolean }
// `bots` is the fold of the other bots, `allBots` the one around every bot (open unless you close it).
// `older` is optional: a view saved by 0.2 has `idle` in its place, and that fold state is dropped.
const view = atom<ViewState>('focus.view', { env: {}, older: {}, bots: null }, { persist: 'plugin' })

const LABELS = {
  en: {
    search: 'Search and filter',
    closeSearch: 'Close search and clear filters',
    placeholder: 'Search tasks',
    filter: 'Filter by status',
    all: 'All statuses',
    matches: (n: number) => n === 1 ? '1 result' : `${n} results`,
    noMatches: 'No matches',
    changeQuery: 'Try another search or change the status filter.',
    markSeen: (n: number) => `Mark ${n} as seen`,
    markHint: 'Clear the visible Done marks in Focus without opening any workspace.',
    dismiss: (title: string) => `Clear follow-up for ${title}`,
    dismissHint: 'Clear the gray dot and leave the workspace open',
    stop: (title: string) => `Close ${title}…`,
    moreMatches: (n: number) => `${n} more quiet matches. Narrow your search.`,
    working: 'Working',
    input: 'Needs you',
    done: 'Done',
    seen: 'Seen',
    idle: 'Idle',
    older: (n: number, open: boolean) => `Quiet ${n} · ${QUIET_DAYS}d+   ${open ? 'Hide' : 'Show'}`,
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
    avatar: (name: string) => `${name} picture`,
    empty: 'No workspaces yet',
    emptyHint: 'Workspaces and bots of this Orca and its paired environments show up here.',
    refresh: 'Refresh',
    loading: 'Loading…',
    loadingPaired: 'Loading paired computers…',
    openFailed: 'Could not activate this workspace. Refresh Focus and try again.',
    failed: 'Something went wrong'
  },
  ko: {
    search: '검색 및 필터',
    closeSearch: '검색 닫기 및 필터 초기화',
    placeholder: '작업 검색',
    filter: '상태 필터',
    all: '전체 상태',
    matches: (n: number) => `결과 ${n}개`,
    noMatches: '일치하는 작업이 없어요',
    changeQuery: '검색어나 상태 필터를 바꿔 보세요.',
    markSeen: (n: number) => `완료 ${n}개 확인`,
    markHint: '작업공간을 열지 않고 현재 보이는 완료 표시만 Focus에서 지웁니다.',
    dismiss: (title: string) => `${title} 이어가기 표시 지우기`,
    dismissHint: '작업공간을 열어 둔 채 회색 점만 지우기',
    stop: (title: string) => `${title} 작업공간 닫기…`,
    moreMatches: (n: number) => `비활성 결과가 ${n}개 더 있어요. 검색어를 좁혀 보세요.`,
    working: '작업중',
    input: '입력 필요',
    done: '완료',
    seen: '확인함',
    idle: '비활성',
    older: (n: number, open: boolean) => `Quiet ${n} · ${QUIET_DAYS}일 이상   ${open ? '접기' : '펼치기'}`,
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
    avatar: (name: string) => `${name} 그림`,
    empty: '아직 워크스페이스가 없어요',
    emptyHint: '이 Orca와 페어링한 환경의 워크스페이스와 봇이 여기에 보여요.',
    refresh: '새로고침',
    loading: '불러오는 중…',
    loadingPaired: '연결된 기기를 불러오는 중…',
    openFailed: '작업공간을 활성화하지 못했어요. Focus를 새로고침한 뒤 다시 눌러 주세요.',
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

/** Only extra quiet rows need a worker lookup. Old replies must not replace a newer search. */
function searchOverflow(): void {
  const generation = ++lookup
  const text = read(query).trim()
  const mode = read(statusFilter)
  if (!(mode === 'idle' || (mode === 'all' && text)) || !read(snapshot)?.environments.some((s) => s.olderHidden)) {
    set(overflow, { items: [], hidden: 0 })
    return
  }
  set(overflow, null)
  void plugin.request('focus.searchQuiet', { query: text }).then(
    (result) => { if (generation === lookup) set(overflow, result) },
    (error) => {
      if (generation !== lookup) return
      set(overflow, { items: [], hidden: 0 })
      fail(error)
    }
  )
}

function showSnapshot(next: FocusSnapshot): void {
  set(snapshot, next)
  set(focused, next.focused)
  set(failure, null)
  if (read(searching)) searchOverflow()
}

async function markSeen(items: Completion[]): Promise<void> {
  if (read(marking)) return
  set(marking, true)
  try {
    showSnapshot(await plugin.request('focus.markSeen', { items }))
  } catch (error) {
    fail(error)
  } finally {
    set(marking, false)
  }
}

function toggleSearch(): void {
  set(searching, !read(searching))
  set(query, '')
  set(statusFilter, 'all')
  searchOverflow()
}

/** After a failed first read (the worker restarting under an open panel) the panel asks again. */
export const RETRY_MS = 1500
const RETRIES = 5

async function load(refresh: boolean, retries = RETRIES): Promise<void> {
  set(refreshing, true)
  try {
    const next = await plugin.request('focus.list', { refresh, progressive: true, expanded: read(view).env })
    showSnapshot(next)
  } catch (error) {
    fail(error)
    if (retries > 0 && !stopped) setTimeout(() => void load(refresh, retries - 1), RETRY_MS)
  } finally {
    set(refreshing, false)
  }
}

let stopped = false
let openRequest = 0

function open(item: FocusItem): void {
  const request = ++openRequest
  void plugin.request('focus.open', { id: item.id }).then(
    ({ opened }) => { if (request === openRequest) set(failure, opened ? null : t().openFailed) },
    (error) => { if (request === openRequest) fail(error) }
  )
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
  void plugin.request('focus.pin', { id: item.id, pinned }).then(showSnapshot, fail)
}

export function setup(ctx: Pick<PanelContext, 'subscriptions'>): void {
  stopped = false
  ctx.subscriptions.push({
    dispose: () => {
      stopped = true
      openRequest++
      lookup++
      resetClose()
    }
  })
  ctx.subscriptions.push(plugin.on('focus.changed', showSnapshot))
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

/** Let Orca animate only the glyph. Align the unboxed check and seen dot on the same center. */
function StatusMark({ status }: { status: FocusStatus }) {
  const done = status === 'done'
  return (
    <Box width={16} height={16} shrink={false} align="center" justify="center">
      {status === 'working' ? <Spinner label={t().working} labelHidden /> :
        <Text tone={TONE[status]} muted={status === 'seen' || status === 'idle'} weight="semibold" size={done ? 'md' : 'xs'}>
          {done ? '✓' : status === 'idle' ? '○' : '●'}
        </Text>}
    </Box>
  )
}

// The title is the only flexible column. ListItem adds 6px above the title and 8px at each side.
const TITLE_HEIGHT = 20
const AGE_WIDTH = 44
const DISMISS_WIDTH = 24
const STAR_WIDTH = 32
const ACTION_HEIGHT = TITLE_HEIGHT + 12

function Line({ item }: { item: FocusItem }) {
  const labels = t()
  const quiet = item.status === 'idle'
  const linked = item.linked?.[0]
  const status = quiet && linked ? linked.status : item.status
  const since = quiet && linked ? linked.since : item.since
  // A bot's agent often names its own chat after the bot; say it once, in the title.
  const said = item.summary ?? item.agent
  const detail = item.bot && repeatsName(said, item.name, item.title) ? null : said
  // Two or more jobs in one workspace: one line each (three at most), so none is hidden.
  const many = item.jobs.length > 1
  const title = (
    <Row gap="xs" align="center">
      <StatusMark status={status} />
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
        weight={status === 'idle' ? 'regular' : 'medium'}
        muted={status === 'idle'}
        tone={status === 'done' || status === 'input' ? TONE[status] : undefined}
        truncate
      >
        {item.botName && (item.status === 'working' || item.status === 'input') ? `${item.botName} · ${item.title}` : item.title}
      </Text>
    </Row>
  )
  return (
    <Stack gap="none">
      <Box direction="row" gap="xs" align="center" height={TITLE_HEIGHT}>
        <Box grow shrink minWidth={0}>
          {title}
        </Box>
        {many ? <Box shrink={false}><Text muted size="xs">{`×${item.jobs.length}`}</Text></Box> : null}
        <Box width={AGE_WIDTH} shrink={false} align="end" justify="center">
          {since > 0 ? <RelativeTime at={since} format="duration" muted /> : null}
        </Box>
      </Box>
      {item.location ? <Text muted size="xs" truncate>{item.location}</Text> : null}
      {linked ? (
        <Row align="center" gap="xs">
          {!quiet ? <StatusMark status={linked.status} /> : null}
          <Text size="xs" muted={linked.status === 'working'} tone={linked.status === 'input' ? 'warning' : undefined} truncate>
            {linked.title}
          </Text>
          {item.linked!.length > 1 ? <Text size="xs" muted>{`+${item.linked!.length - 1}`}</Text> : null}
        </Row>
      ) : null}
      {quiet ? null : many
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

function clearDot(item: FocusItem): void {
  if (item.seenAt === undefined || item.pinned) return
  void plugin.request('focus.dismissSeen', { id: item.id, seenAt: item.seenAt }).then(showSnapshot, fail)
}

/** One row: press it to open its workspace; the star on the right keeps it on top. */
function StarRow({ item }: { item: FocusItem }) {
  const labels = t()
  const seenAt = item.seenAt
  return (
    <Box direction="row" width="100%" gap="none" align="start">
      <Box grow shrink minWidth={0}>
        <List label={[item.title, item.location, item.status !== 'idle' || !item.linked ? labels[item.status] : null,
          item.linked?.[0] && labels[item.linked[0].status]].filter(Boolean).join(' · ')}>
          <ListItem current={item.id === read(focused)} onPress={() => open(item)}>
            <Line item={item} />
          </ListItem>
        </List>
      </Box>
      <Box width={DISMISS_WIDTH} height={ACTION_HEIGHT} shrink={false} align="center" justify="center">
        {item.canClose && !item.bot ? (
          <IconButton icon="close" label={labels.stop(item.title)} variant="ghost" size="xs" onPress={() => reviewClose(item)} />
        ) : item.status === 'seen' && seenAt !== undefined && !item.pinned ? (
          <IconButton icon="remove" label={labels.dismiss(item.title)} tooltip={labels.dismissHint}
            variant="ghost" size="xs" onPress={() => clearDot(item)} />
        ) : null}
      </Box>
      <Box width={STAR_WIDTH} height={ACTION_HEIGHT} shrink={false} align="center" justify="center">
        {item.pinned ? (
          <Box width="100%">
            <List label={labels.unpin}>
              <ListItem onPress={() => pin(item, false)}>
                <Box height={TITLE_HEIGHT} align="center" justify="center">
                  <Text size="xs">⭐</Text>
                </Box>
              </ListItem>
            </List>
          </Box>
        ) : (
          <IconButton icon="star" label={labels.pin} tooltip={labels.pin} variant="ghost" size="xs" onPress={() => pin(item, true)} />
        )}
      </Box>
    </Box>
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

function isExpanded(section: EnvSection): boolean {
  return read(view).env[section.id] ?? (!section.error && (section.here || section.pinned.length + section.active.length > 0))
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
      open={isExpanded(section)}
      onChange={(open) => {
        update(view, (v) => ({ ...v, env: { ...v.env, [section.id]: open } }))
        if (open && !section.here && !section.error) {
          void plugin.request('focus.refreshHost', { id: section.id }).catch(fail)
        }
      }}
    />
  )
  // Keep the edit button beside the heading only. All rows get the full panel width.
  const contents = isExpanded(section) ? (
    <Stack gap="xs">
      {section.error ? (
        <Callout tone="warning" title={labels.unreachable}>
          {section.error}
        </Callout>
      ) : null}
      {section.pinned.length > 0 ? <Rows items={section.pinned} /> : null}
      {section.active.length > 0 ? <Rows items={section.active} /> : null}
      {section.pinned.length + section.active.length + older === 0 && !section.error ? (
        <Text muted size="xs">
          {labels.nothing}
        </Text>
      ) : null}
      {older > 0 ? (
        <Stack gap="xs">
          <Button size="sm" variant="outline" icon={olderOpen ? 'collapse' : 'expand'}
            onPress={() => update(view, (v) => ({ ...v, older: { ...v.older, [section.id]: !olderOpen } }))}>
            {labels.older(older, olderOpen)}
          </Button>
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
  ) : null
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
          <Box width={STAR_WIDTH} shrink={false} align="center">
            <IconButton icon="edit" label={labels.rename(section.name)} tooltip={labels.rename(section.name)} variant="ghost" size="xs" onPress={() => startRename(section)} />
          </Box>
        </Row>
      )}
      {renaming ? null : contents}
    </Stack>
  )
}

/** Pinned and active bots; without any, the fold of the other bots is the only one. */
function listedBots(bots: BotSection): FocusItem[] {
  return [...bots.pinned, ...(bots.active ?? [])]
}

function Bots({ bots }: { bots: BotSection }) {
  const labels = t()
  const state = read(view)
  const listed = listedBots(bots)
  const all = [...listed, ...bots.folded]
  if (all.length === 0) return null
  const others = bots.folded.length > 0 ? (
    <Collapsible
      title={listed.length > 0 ? labels.otherBots(bots.folded.length) : labels.bots(bots.folded.length)}
      description={tally(bots.folded) || undefined}
      open={state.bots ?? false}
      onChange={(open) => update(view, (v) => ({ ...v, bots: open }))}
    >
      <Rows items={bots.folded} />
    </Collapsible>
  ) : null
  if (listed.length === 0) return others
  return (
    <Collapsible
      title={labels.bots(all.length)}
      description={tally(all) || undefined}
      open={state.allBots ?? true}
      onChange={(open) => update(view, (v) => ({ ...v, allBots: open }))}
    >
      <Stack gap="xs">
        <Rows items={listed} />
        {others}
      </Stack>
    </Collapsible>
  )
}

/** Search results are independent of the saved environment, quiet and bot folds. */
function resultsFor(data: FocusSnapshot): FocusItem[] | null {
  const text = read(query).trim()
  const mode = read(statusFilter)
  if (!text && mode === 'all') return null
  const matches = allItems(data).filter((item) =>
    (mode === 'all' || (item.status === mode && !(mode === 'idle' && item.linked)) ||
      item.linked?.some((p) => p.status === mode)) && (!text || matchesQuery(item, text))
  )
  return matches.concat(read(overflow)?.items ?? [])
}

function visibleCompletions(data: FocusSnapshot, results: FocusItem[] | null): Completion[] {
  const listed = listedBots(data.bots)
  const botsOpen = listed.length === 0 || (read(view).allBots ?? true)
  const visible = results ?? [
    ...(botsOpen ? listed : []),
    ...(botsOpen && read(view).bots ? data.bots.folded : []),
    ...data.environments.flatMap((s) => isExpanded(s) && read(editing) !== s.id ? [...s.pinned, ...s.active] : [])
  ]
  return visible.flatMap((i) => i.status === 'done' && i.completion !== undefined ? [{ id: i.id, token: i.completion }] : [])
}

function SearchControls() {
  const labels = t()
  const options = (['all', 'input', 'working', 'done', 'seen', 'idle'] as const).map((value) => ({ value, label: labels[value] }))
  return (
    <Row gap="xs" align="center">
      <Box grow shrink minWidth={0}>
        <Input
          type="search"
          label={labels.search}
          labelHidden
          placeholder={labels.placeholder}
          value={read(query)}
          maxLength={120}
          onChange={(value) => {
            set(query, value)
            searchOverflow()
          }}
        />
      </Box>
      <Box width={108} shrink={false}>
        <Select
          label={labels.filter}
          labelHidden
          value={read(statusFilter)}
          options={options}
          onChange={(value) => {
            set(statusFilter, value as FocusStatus | 'all')
            searchOverflow()
          }}
        />
      </Box>
    </Row>
  )
}

function SearchResults({ data, items }: { data: FocusSnapshot; items: FocusItem[] }) {
  const labels = t()
  const extra = read(overflow)
  if (items.length === 0) return extra
    ? <EmptyState icon="search" title={labels.noMatches} description={labels.changeQuery} />
    : <Text muted>{labels.loading}</Text>
  return (
    <Stack gap="sm">
      {data.environments.map((section) => {
        const rows = items.filter((item) => item.env === section.id)
        return rows.length ? (
          <Stack key={section.id} gap="xs">
            <Text weight="semibold" truncate>{section.name}</Text>
            <Rows items={rows} />
          </Stack>
        ) : null
      })}
      {extra?.hidden ? <Text muted size="xs">{labels.moreMatches(extra.hidden)}</Text> : null}
    </Stack>
  )
}

/** Orca draws an sm IconButton 32 px square (`icon-sm`); the refresh slot keeps that size while it spins. */
export const REFRESH_SLOT = 32

export default function Panel() {
  const confirmation = closeScreen(clearDot)
  if (confirmation) return confirmation
  const labels = t()
  const data = read(snapshot)
  const error = read(failure)
  const results = data ? resultsFor(data) : null
  const done = data ? visibleCompletions(data, results) : []
  const searchOpen = read(searching)
  // panel.css keeps this part in view while the list scrolls.
  const toolbar = (
    <Stack gap="xs">
      <Row gap="xs" align="center">
        <Box grow shrink minWidth={0}>
          {results ? <Text muted size="xs">{labels.matches(results.length)}</Text> : (
            <Row gap="xs" wrap>
              {data && data.counts.input > 0 ? <Badge tone="warning">{`${labels.input} ${data.counts.input}`}</Badge> : null}
              {data && data.counts.done > 0 ? <Badge tone="success">{`${labels.done} ${data.counts.done}`}</Badge> : null}
              {data && data.counts.working > 0 ? <Badge tone="accent">{`${labels.working} ${data.counts.working}`}</Badge> : null}
            </Row>
          )}
        </Box>
        <IconButton icon={searchOpen ? 'close' : 'search'} label={searchOpen ? labels.closeSearch : labels.search}
          variant="ghost" size="xs" onPress={toggleSearch} />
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
      {searchOpen ? <SearchControls /> : null}
    </Stack>
  )
  const notices = (
    <Stack gap="xs">
      {closeNotice()}
      {data?.loadingPaired ? <Text muted size="xs">{labels.loadingPaired}</Text> : null}
      {done.length > 0 ? (
        <Row justify="end">
          <Button icon="check" variant="ghost" size="xs" tooltip={labels.markHint} disabled={read(marking)}
            onPress={() => markSeen(done)}>{labels.markSeen(done.length)}</Button>
        </Row>
      ) : null}
    </Stack>
  )
  const problem = error ? (
    <Callout tone="danger" title={labels.failed}>
      {error}
    </Callout>
  ) : null
  const page = (content: OrcaNode) => (
    <Stack gap="xs">
      {toolbar}
      {notices}
      <Stack gap="md">
        {problem}
        {content}
      </Stack>
    </Stack>
  )
  if (!data) return page(problem ? null : <Text muted>{labels.loading}</Text>)
  if (results) return page(<SearchResults data={data} items={results} />)
  const rows =
    data.bots.pinned.length +
    (data.bots.active?.length ?? 0) +
    data.bots.folded.length +
    data.environments.reduce((n, s) => n + s.pinned.length + s.active.length + s.older.length + s.olderHidden + (s.error ? 1 : 0), 0)
  if (rows === 0) {
    return page(data.loadingPaired ? null : <EmptyState icon="check" title={labels.empty} description={labels.emptyHint} />)
  }
  return page([
    <Bots key="bots" bots={data.bots} />,
    ...data.environments.map((section) => <Environment key={section.id} section={section} />)
  ])
}
