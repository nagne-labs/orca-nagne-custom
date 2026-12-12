import { atom, Button, Callout, env, IconButton, plugin, read, Row, set, Spinner, Stack, Text } from 'orca'
import type { CloseAction, CloseResult, CloseReview } from '../protocol'
import type { FocusItem } from './model'

type Flow =
  | { phase: 'busy' }
  | { phase: 'review' | 'final'; review: CloseReview; item: FocusItem; action?: CloseAction }
  | { phase: 'result'; result: CloseResult }
  | { phase: 'error' }

// Transient by design. Reopening the panel never restores a destructive confirmation.
const flow = atom<Flow | null>(null)
let request = 0
let dismissTimer: ReturnType<typeof setTimeout> | undefined

function cancel(token: string): void {
  void plugin.request('focus.cancelClose', { token }).catch(() => undefined)
}

export function resetClose(): void {
  clearTimeout(dismissTimer)
  const current = read(flow)
  request++
  set(flow, null)
  if (current && 'review' in current) cancel(current.review.token)
}

async function run(action: () => Promise<Flow>): Promise<void> {
  if (read(flow)?.phase === 'busy') return
  const id = ++request
  set(flow, { phase: 'busy' })
  try {
    const next = await action()
    if (id !== request) {
      if ('review' in next) cancel(next.review.token)
      return
    }
    set(flow, next)
    if (next.phase === 'result' && succeeded(next.result)) {
      dismissTimer = setTimeout(() => { if (id === request) resetClose() }, 3000)
    }
  } catch {
    if (id === request) set(flow, { phase: 'error' })
  }
}

export function reviewClose(item: FocusItem): void {
  const current = read(flow)
  if (current && current.phase !== 'error' && current.phase !== 'result') return
  if (current) resetClose()
  void run(async () => ({ phase: 'review', item, review: await plugin.request('focus.reviewClose', { id: item.id }) }))
}

function succeeded(result: CloseResult): boolean {
  return !result.uncertain && (result.removed ?? (result.closed === result.total))
}

/** Finishing a request always returns to the list. Only successes fade automatically. */
export function closeNotice() {
  const current = read(flow)
  if (current?.phase !== 'result' && current?.phase !== 'error') return null
  const ko = env.locale.toLowerCase().startsWith('ko')
  let title = ko ? '요청을 중단했습니다' : 'Request interrupted'
  let detail = ko ? '대상을 확인할 수 없거나 요청이 만료됐습니다. 새로고침 후 다시 확인하세요.'
    : 'The workspace could not be verified or the review expired. Refresh and check again.'
  if (current.phase === 'result') {
    const { closed, total, removed } = current.result
    const stopped = ko ? `터미널 ${total}개 중 ${closed}개 종료 확인` : `${closed} of ${total} terminals stopped`
    if (succeeded(current.result)) {
      return <Callout tone="success" title={removed ? (ko ? '작업공간 삭제 완료' : 'Workspace removed') : stopped} />
    }
    title = removed === false ? (ko ? '삭제를 확인하지 못했습니다' : 'Removal not confirmed') : stopped
    detail = removed === false
      ? (ko ? '변경 파일이나 실행 중인 세션이 있을 수 있습니다. 새로고침 후 상태를 확인하세요.'
        : 'Check for uncommitted files or active sessions. Refresh to verify the result.')
      : (ko ? '남은 터미널 상태를 확인하지 못해 추가 종료를 중단했습니다.'
        : 'Remaining terminals could not be verified. No further requests were sent.')
  }
  return (
    <Row gap="xs" align="start">
      <Callout tone="warning" title={title}>{detail}</Callout>
      <IconButton icon="close" size="xs" label={ko ? '안내 닫기' : 'Dismiss notice'} onPress={resetClose} />
    </Row>
  )
}

export function closeScreen(clearDot: (item: FocusItem) => void) {
  const current = read(flow)
  if (!current || current.phase === 'result' || current.phase === 'error') return null
  const ko = env.locale.toLowerCase().startsWith('ko')
  if (current.phase === 'busy') return <Spinner label={ko ? '처리 중…' : 'Please wait…'} />
  const { review, item, phase } = current
  const { token, machine, title, path, count, names, checkoutBranch } = review
  const final = phase === 'final'
  const removing = current.action === 'remove'
  const heading = !final ? (ko ? '1/2 · 대상 확인' : '1/2 · Review workspace')
    : removing ? (ko ? '2/2 · 작업공간 삭제 확인' : '2/2 · Confirm removal')
      : (ko ? '2/2 · 최종 종료 확인' : '2/2 · Confirm stop')
  const confirm = (action: CloseAction) => run(async () => {
    const next = await plugin.request('focus.confirmClose', { token, action })
    return { phase: 'final', action, item, review: { ...review, token: next.token } }
  })
  const stopLabel = ko ? `터미널 ${count}개 종료` : `Stop ${count} terminal${count === 1 ? '' : 's'}`
  return (
    <Stack gap="sm">
      <Text weight="semibold">{heading}</Text>
      <Text weight="medium">{`${machine} · ${title}`}</Text>
      <Text muted size="xs">{path}</Text>
      {checkoutBranch !== undefined ? <Text size="xs">{`Git · ${checkoutBranch || (ko ? '브랜치 없음' : 'No branch')}`}</Text> : null}
      <Callout tone={final ? 'danger' : 'warning'}
        title={ko ? `터미널 ${count}개` : `${count} terminal${count === 1 ? '' : 's'}`}>
        {removing || (!final && checkoutBranch !== undefined) ? (ko ?
          '작업공간을 삭제하면 실행 중인 세션이 중단되고 위 경로의 체크아웃 폴더가 삭제됩니다. Git 브랜치는 남습니다. 저장하지 않은 작업은 사라질 수 있습니다.'
          : 'Removing this workspace stops its sessions and deletes the checkout folder above. The Git branch stays. Unsaved work may be lost.')
          : final ? (ko ? '실행 중인 명령과 에이전트가 중단됩니다. 저장하지 않은 작업은 사라질 수 있습니다.'
          : 'Running commands and terminal agents will stop. Unsaved work may be lost.')
          : (ko ? '이 작업공간의 터미널을 모두 종료합니다. 파일과 다른 작업공간은 유지됩니다.'
            : 'Close all terminals in this workspace. Files and other workspaces are preserved.')}
      </Callout>
      {names.map((name, i) => <Text key={i} size="xs" truncate>{name}</Text>)}
      {count > names.length ? <Text size="xs" muted>{`+${count - names.length}`}</Text> : null}
      <Row gap="sm" wrap>
        <Button variant="outline" onPress={resetClose}>{ko ? '취소' : 'Cancel'}</Button>
        {!final && count > 0 ? <Button onPress={() => confirm('stop')}>
          {ko ? '터미널만 종료…' : 'Stop terminals only…'}
        </Button> : null}
      </Row>
      {!final && checkoutBranch !== undefined ? (
        <Button variant="outline" tone="danger" onPress={() => confirm('remove')}>
          {ko ? '작업공간 삭제…' : 'Remove workspace…'}
        </Button>
      ) : null}
      {removing ? (
        <Text tone="danger" weight="semibold">
          {ko ? '이 작업공간을 디스크에서 삭제합니다. 되돌릴 수 없습니다.' : 'This deletes the checkout from disk. This cannot be undone.'}
        </Text>
      ) : null}
      {final ? (
        <Button tone="danger" onPress={() => run(async () => ({
          phase: 'result', result: await plugin.request('focus.executeClose', { token })
        }))}>{removing ? (ko ? '체크아웃 폴더 삭제' : 'Delete checkout folder') : stopLabel}</Button>
      ) : item.status === 'seen' && !item.pinned && item.seenAt !== undefined ? (
        <Button variant="ghost" onPress={() => { resetClose(); clearDot(item) }}>
          {ko ? '종료하지 않고 회색 점만 지우기' : 'Clear dot only and keep running'}
        </Button>
      ) : null}
    </Stack>
  )
}
