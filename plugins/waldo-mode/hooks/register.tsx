import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { WaldoNote, WaldoUsage } from '../types'

const PANE = 'waldo'
const TITLE = '왈도 모드'

// 모양이 바뀌면 shape 태그를 올린다 (예전 값은 버려짐).
const done = atom({ plugin: 'waldo-mode', key: 'done' } as const, [], { shape: 'done-1' })
const notes = atom({ plugin: 'waldo-mode', key: 'notes' } as const, [], { shape: 'notes-1' })
const usage = atom({ plugin: 'waldo-mode', key: 'usage' } as const, null, { shape: 'usage-1' })
const warned = atom({ plugin: 'waldo-mode', key: 'warned' } as const, 0, { shape: 'warned-1' })

const RULES = [
  ['✍', '사람이 쓴 것처럼, 군더더기 없이'],
  ['⏱', '한도: 여유 많으면 빠르게, 적으면 아껴서'],
  ['🛡', '레버리지 금지, 투자는 항상 안전하게'],
  ['🎯', '목표: 월 7~10% 이익'],
  ['🧩', '반복 작업은 스킬로'],
  ['🚀', '앱을 만들면 랜딩페이지도'],
] as const

const APPROVALS = [
  { id: 'agency-price', where: '대행', text: '판매글 가격·패키지 확정' },
  { id: 'agency-kmong', where: '대행', text: '크몽 판매자·서비스 등록' },
  { id: 'agency-client', where: '대행', text: '첫 고객 연락·계약 조건' },
  { id: 'products-signup', where: '상품', text: 'Etsy·Gumroad·크몽 가입' },
  { id: 'products-list', where: '상품', text: '상품 등록·가격 확정' },
  { id: 'youtube-upload', where: '유튜브', text: '녹음·업로드·공개 (첫 5편 한 편씩)' },
]

const RISKY = /레버리지|신용\s*매수|미수|마진\s*거래|선물\s*옵션|선물거래|인버스\s*2x|[23]배\s*(ETF|레버)|leverage|margin|futures/i

const SECTION = [
  '# 왈도 모드',
  '사용자(Waldo)가 켜 둔 작업 원칙입니다. 항상 따르세요.',
  ...RULES.map(([, r]) => `- ${r}`),
  '- 판매처 가입, 상품 등록, 가격 확정, 업로드·공개, 고객 연락은 Waldo 승인 전에 하지 않습니다.',
].join('\n')

const LIMIT_NAME: Record<string, string> = { five_hour: '5시간', seven_day: '7일', seven_day_opus: '7일 Opus', session: '세션' }

const tone = (p: number) => (p < 50 ? 'success' : p < 80 ? 'warning' : 'error')
const pace = (p: number) =>
  p < 50 ? ['여유 있어요', '빠르게 밀고 나가도 돼요'] : p < 80 ? ['보통', '꼭 필요한 것부터'] : ['아껴 쓰기', '짧게, 꼭 필요한 것만']
const ago = (ms: number) => {
  const m = Math.floor(ms / 60000)
  return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간 ${m % 60}분`
}

async function refresh($: EngineInterface) {
  try {
    const u = await $.session.usage()
    const next: WaldoUsage = {
      context: u.context.percent,
      cost: u.cost?.usd,
      limits: u.rateLimits.map(l => ({ kind: l.kind, percent: Math.round(l.percentUsed), resetsAt: l.resetsAt })),
      startedAt: u.startedAt,
      checkedAt: Date.now(),
    }
    await update($, usage, () => next)
    const top = Math.max(0, ...next.limits.map(l => l.percent))
    $.ui.status(next.limits.length ? `왈도 · 한도 ${top}%` : '왈도 모드')
  } catch {
    // 사용량을 못 읽어도 패널은 그대로 그린다.
  }
}

async function save($: EngineInterface) {
  await $.store.set('done', await read($, done))
  await $.store.set('notes', await read($, notes))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'waldo', description: '왈도 모드 패널 열기' })
    const d = await $.store.get('done')
    const n = await $.store.get('notes')
    if (Array.isArray(d)) await update($, done, () => d.filter((x): x is string => typeof x === 'string'))
    if (Array.isArray(n)) await update($, notes, () => n as WaldoNote[])
    void refresh($)
    $.clock.every(60_000, () => void refresh($))
    void $.ui.open({ id: PANE, title: TITLE })
    return next(e)
  })

  on('command.run', { command: 'waldo' }, async $ => {
    await refresh($)
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: '왈도 모드 패널을 열었어요.' }
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    void refresh($)
    return r
  })

  // 레버리지 계열 단어가 보이면 원칙을 한 번 더 알려 준다. 막지는 않는다.
  on('prompt.submit', async ($, e, next) => {
    if (RISKY.test(e.text)) {
      await update($, warned, n => n + 1)
      $.ui.toast('🛡 왈도 원칙: 레버리지 금지, 안전하게')
    }
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    return { ...r, sections: [...r.sections, { id: 'waldo-mode', text: SECTION, scope: 'session' }] }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input, Progress } = $.ui.resolve(e)
    const ticked = await read($, done)
    const memo = await read($, notes)
    const u = await read($, usage)
    const hits = await read($, warned)
    const isTerm = e.surface === 'terminal'
    const top = Math.max(0, ...(u?.limits ?? []).map(l => l.percent))
    const [paceTitle, paceText] = pace(top)
    const doneCount = APPROVALS.filter(a => ticked.includes(a.id)).length

    const toggle = (id: string) => async () => {
      await update($, done, list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))
      await save($)
    }
    const addNote = async (text: string) => {
      const t = text.trim()
      if (!t) return
      await update($, notes, list => [{ id: `${Date.now()}`, text: t, at: Date.now() }, ...list].slice(0, 20))
      await save($)
    }
    const dropNote = (id: string) => async () => {
      await update($, notes, list => list.filter(n => n.id !== id))
      await save($)
    }

    const Card = (p: { title: string; right?: string; children?: RenderChildren }) => (
      <Box flexDirection="column" borderStyle="round" borderColor="promptBorder" paddingX={1} gap={isTerm ? 0 : 0.5}>
        <Box flexDirection="row" justifyContent="space-between">
          <Text bold color="claude">{p.title}</Text>
          {p.right ? <Text dimColor>{p.right}</Text> : null}
        </Box>
        {p.children}
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Text bold>🧭 왈도 모드</Text>
          <Text color="success">● 켜짐{u ? ` · ${ago(Date.now() - u.startedAt)}째` : ''}</Text>
        </Box>

        <Card title="한도" right={u ? `${ago(Date.now() - u.checkedAt)} 전 확인` : '확인 중'}>
          <Text color={tone(top)} bold>{paceTitle} <Text dimColor>· {paceText}</Text></Text>
          {(u?.limits ?? []).map(l => (
            <Progress
              key={l.kind}
              label={LIMIT_NAME[l.kind] ?? l.kind}
              value={l.percent}
              max={100}
              valueText={`${l.percent}%${l.resetsAt ? ` · ${new Date(l.resetsAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 초기화` : ''}`}
              color={tone(l.percent)}
            />
          ))}
          {u?.context !== undefined && (
            <Progress label="대화 길이" value={Math.round(u.context)} max={100} valueText={`${Math.round(u.context)}%`} color={tone(u.context)} />
          )}
          {u && u.limits.length === 0 && <Text dimColor>이 세션은 한도 정보를 주지 않아요.</Text>}
        </Card>

        <Card title="승인 대기" right={`${APPROVALS.length - doneCount}건 남음`}>
          <Progress label="진행" value={doneCount} max={APPROVALS.length} valueText={`${doneCount}/${APPROVALS.length}`} color="success" />
          {APPROVALS.map(a => {
            const isDone = ticked.includes(a.id)
            return (
              <Button key={a.id} plain onPress={toggle(a.id)}>
                <Text dimColor={isDone} strikethrough={isDone}>
                  <Text color={isDone ? 'success' : 'warning'}>{isDone ? '✔' : '○'}</Text> {a.text} <Text dimColor>{a.where}</Text>
                </Text>
              </Button>
            )
          })}
        </Card>

        <Card title="원칙" right={hits ? `🛡 경고 ${hits}번` : undefined}>
          {RULES.map(([icon, r]) => (
            <Text key={r}>{icon} {r}</Text>
          ))}
        </Card>

        <Card title="메모" right={memo.length ? `${memo.length}개` : undefined}>
          <Input key="note" placeholder="떠오른 할 일·아이디어 적기" submitLabel="추가" onSubmit={v => void addNote(v)} />
          {memo.map(n => (
            <Box key={n.id} flexDirection="row" justifyContent="space-between">
              <Text>• {n.text}</Text>
              <Button key={`x-${n.id}`} plain onPress={dropNote(n.id)}><Text dimColor>지우기</Text></Button>
            </Box>
          ))}
        </Card>
      </Box>
    )
  })
}
