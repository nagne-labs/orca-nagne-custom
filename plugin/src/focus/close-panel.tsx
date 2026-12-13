import { atom, Button, Callout, env, IconButton, plugin, read, Row, set, Spinner, Stack, Text } from 'orca'
import type { CloseAction, CloseBlock, CloseResult, CloseReview, RemovalIssue } from '../protocol'
import type { FocusItem } from './model'

type Flow =
  | { phase: 'busy' }
  | { phase: 'review' | 'final'; review: CloseReview; item: FocusItem; action?: CloseAction }
  | { phase: 'result'; result: CloseResult; workspace: string }
  | { phase: 'error'; reason: CloseBlock; workspace?: string; projectPath?: string }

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
    if (id === request) set(flow, { phase: 'error', reason: 'connection' })
  }
}

export function reviewClose(item: FocusItem): void {
  const current = read(flow)
  if (current && current.phase !== 'error' && current.phase !== 'result') return
  if (current) resetClose()
  void run(async () => {
    const review = await plugin.request('focus.reviewClose', { id: item.id })
    return 'blocked' in review ? { phase: 'error', reason: review.blocked, workspace: item.title, projectPath: review.projectPath }
      : { phase: 'review', item, review }
  })
}

function succeeded(result: CloseResult): boolean {
  return !result.uncertain && (result.removed ?? (result.closed === result.total))
}

const removalHelp: Record<RemovalIssue['reason'], { ko: string; en: string }> = {
  changes: {
    ko: '수정한 파일을 보호하기 위해 삭제를 중단했습니다. 이 작업공간에서 변경을 커밋하거나 Git에 임시 보관한 뒤 다시 시도하세요.',
    en: 'Removal stopped to protect your edits. Commit them or save them temporarily with Git stash in this workspace.'
  },
  untracked: {
    ko: 'Git에 저장되지 않은 파일이나 링크가 있습니다. 해당 항목을 작업공간 밖에 보관한 뒤 다시 시도하세요.',
    en: 'Untracked files or links blocked removal. Move them outside this workspace before retrying.'
  },
  sessions: {
    ko: '세션 종료를 확인하지 못했습니다. 이 작업공간의 터미널과 에이전트를 확인하세요.',
    en: 'Session shutdown could not be confirmed. Check this workspace’s terminals and agents.'
  },
  gitStart: { ko: 'Orca가 Git을 시작하지 못했습니다. 해당 기기에서 프로젝트 폴더 경로와 Git 설치를 확인하세요.',
    en: 'Orca could not start Git. Check the project path and Git installation on that computer.' },
  timeout: { ko: '삭제 응답을 기다리는 시간이 지났습니다. 기기에서 삭제가 진행 중일 수 있으니 작업공간 상태를 확인하세요.',
    en: 'The request timed out. Removal may still be running on that computer. Check the workspace before retrying.' },
  locked: { ko: 'Git에서 잠근 작업공간입니다. 잠금 사유를 확인하세요.', en: 'Git has locked this worktree. Check the lock reason.' },
  submodules: { ko: '하위 모듈이 있어 삭제하지 않았습니다. 보관할 변경 사항을 확인하세요.', en: 'Submodules blocked removal. Check them for local work.' },
  pending: { ko: '삭제가 진행 중입니다. 새로고침으로 완료 여부를 확인하세요.', en: 'Removal is in progress. Refresh to check the result.' },
  replaced: { ko: '같은 경로에 다른 작업공간이 있습니다. 새로고침 후 대상을 확인하세요.', en: 'A different checkout now occupies this path. Refresh and check the target.' }
}

const blockedHelp: Record<CloseBlock, { ko: string; en: string }> = {
  missingProject: { ko: '등록된 프로젝트 폴더를 찾을 수 없습니다. 경로를 확인한 뒤 이미 옮겼다면 Orca에서 이전 프로젝트 등록을 해제하세요.',
    en: 'The registered project folder is missing. Check the path. If you moved the project, remove its old registration in Orca.' },
  expired: { ko: '확인 시간 60초가 지났습니다. ×를 눌러 다시 확인하세요.',
    en: 'The 60-second review expired. Select × to review again.' },
  review: { ko: '이 확인 요청은 더 이상 유효하지 않습니다. ×를 눌러 처음부터 확인하세요.',
    en: 'This review is no longer active. Select × to start a new review.' },
  target: { ko: '작업공간이 변경됐거나 목록에서 사라졌습니다. 기기와 경로를 확인하세요.',
    en: 'The workspace changed or left the list. Check the computer and path.' },
  checkout: { ko: 'Git 체크아웃을 확인하지 못했습니다. 경로와 브랜치를 확인하세요. 기본 작업공간과 main은 삭제할 수 없습니다.',
    en: 'Could not verify the Git checkout. Check the path and branch. The primary checkout and main are protected.' },
  terminals: { ko: '터미널 구성이 바뀌었거나 실행 상태를 확인하지 못했습니다. 해당 작업공간의 탭을 확인하세요.',
    en: 'Terminals changed or their running state could not be verified. Check the workspace tabs.' },
  connection: { ko: 'Orca에서 응답을 확인하지 못했습니다. 기기 연결과 작업공간 상태를 확인하세요.',
    en: 'Orca did not confirm the request. Check the connection and workspace state.' }
}

/** Finishing a request always returns to the list. Only successes fade automatically. */
export function closeNotice() {
  const current = read(flow)
  if (current?.phase !== 'result' && current?.phase !== 'error') return null
  const ko = env.locale.toLowerCase().startsWith('ko')
  let title = current.workspace || (ko ? '요청을 중단했습니다' : 'Request interrupted')
  let detail = current.phase === 'error' ? blockedHelp[current.reason][ko ? 'ko' : 'en'] : ''
  if (current.phase === 'error' && current.projectPath) detail += ' · ' + current.projectPath
  if (current.phase === 'result') {
    const { closed, total, removed, issue } = current.result
    const stopped = ko ? `터미널 ${total}개 중 ${closed}개 종료 확인` : `${closed} of ${total} terminals stopped`
    if (succeeded(current.result)) {
      return <Callout tone="success" title={removed ? (ko ? '작업공간 삭제 완료' : 'Workspace removed') : stopped} />
    }
    if (removed === false) {
      title = current.workspace
      detail = issue ? removalHelp[issue.reason][ko ? 'ko' : 'en']
        : (ko ? '삭제 완료 응답이 없습니다. 다시 시도하기 전에 목록을 새로고침해 확인하세요.'
          : 'Removal was not confirmed. Refresh to check the workspace before retrying.')
      if (issue?.example) detail += (ko ? ' 첫 항목 · ' : ' First item · ') + issue.example
    } else {
      title = stopped
      detail = ko ? '남은 터미널 상태를 확인하지 못해 추가 종료를 중단했습니다.'
        : 'Remaining terminals could not be verified. No further requests were sent.'
    }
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
    if ('blocked' in next) return { phase: 'error', reason: next.blocked, workspace: `${machine} · ${title}` }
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
      {review.inactiveCount && (removing || (!final && checkoutBranch !== undefined)) ? (
        <Text size="xs">{ko ? `실행이 끝난 탭 ${review.inactiveCount}개도 작업공간과 함께 사라집니다.`
          : `Removing this workspace also removes its inactive tabs (${review.inactiveCount}).`}</Text>
      ) : null}
      {review.detachedCount ? (
        <Text size="xs">{ko ? `탭이 닫힌 채 실행 중인 터미널 ${review.detachedCount}개도 포함됩니다.`
          : `Includes ${review.detachedCount} running terminal${review.detachedCount === 1 ? '' : 's'} with no open tab.`}</Text>
      ) : null}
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
        <Button tone="danger" onPress={() => run(async () => {
          const result = await plugin.request('focus.executeClose', { token })
          const workspace = `${machine} · ${title}`
          return 'blocked' in result ? { phase: 'error', reason: result.blocked, workspace, projectPath: result.projectPath }
            : { phase: 'result', workspace, result }
        })}>{removing ? (ko ? '체크아웃 폴더 삭제' : 'Delete checkout folder') : stopLabel}</Button>
      ) : item.status === 'seen' && !item.pinned && item.seenAt !== undefined ? (
        <Button variant="ghost" onPress={() => { resetClose(); clearDot(item) }}>
          {ko ? '종료하지 않고 회색 점만 지우기' : 'Clear dot only and keep running'}
        </Button>
      ) : null}
    </Stack>
  )
}
