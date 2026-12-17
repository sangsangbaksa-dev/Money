import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

const PANE = 'waldo'
const TITLE = '왈도 모드'

// 승인 대기 체크 표시. 항목 id가 바뀌면 shape 태그도 올린다.
const done = atom({ plugin: 'waldo-mode', key: 'done' } as const, [], { shape: 'done-1' })

const RULES = [
  '사람이 쓴 것처럼, 군더더기 없이',
  '한도: 여유 많으면 빠르게, 조금 남으면 아껴서',
  '투자: 레버리지 금지, 항상 안전하게',
  '목표: 월 7~10% 이익',
  '반복 작업은 스킬로 만들고 적극 사용',
  '앱을 만들면 랜딩페이지도 반드시',
]

// Money 저장소 README들의 "Waldo 승인 필요" 항목
const APPROVALS = [
  { id: 'agency-price', where: 'agency', text: '대행 판매글 가격·패키지 확정' },
  { id: 'agency-kmong', where: 'agency', text: '크몽 판매자·서비스 등록' },
  { id: 'agency-client', where: 'agency', text: '첫 고객 연락·계약 조건' },
  { id: 'products-signup', where: 'products', text: 'Etsy·Gumroad·크몽 가입' },
  { id: 'products-list', where: 'products', text: '상품 등록·가격 확정' },
  { id: 'youtube-upload', where: 'youtube', text: '음성 녹음·업로드·공개 (첫 5편 한 편씩)' },
]

const SECTION = [
  '# 왈도 모드',
  '사용자(Waldo)가 켜 둔 작업 원칙입니다. 항상 따르세요.',
  ...RULES.map(r => `- ${r}`),
  '- 판매처 가입, 상품 등록, 가격 확정, 업로드·공개, 고객 연락은 Waldo 승인 전에 하지 않습니다.',
].join('\n')

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'waldo', description: '왈도 모드 패널 열기' })
    void $.ui.open({ id: PANE, title: TITLE })
    return next(e)
  })

  on('command.run', { command: 'waldo' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: '왈도 모드 패널을 열었어요.' }
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    return { ...r, sections: [...r.sections, { id: 'waldo-mode', text: SECTION, scope: 'session' }] }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const ticked = await read($, done)
    const left = APPROVALS.filter(a => !ticked.includes(a.id)).length
    const toggle = (id: string) => () =>
      update($, done, list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Text bold>원칙</Text>
          {RULES.map(r => <Text>· {r}</Text>)}
        </Box>
        <Box flexDirection="column">
          <Text bold>승인 대기 {left}건</Text>
          {APPROVALS.map(a => {
            const isDone = ticked.includes(a.id)
            return (
              <Box flexDirection="row" gap={1}>
                <Button key={a.id} plain onPress={toggle(a.id)}>
                  <Text dimColor={isDone}>{isDone ? '☑' : '☐'} {a.text} <Text dimColor>{a.where}</Text></Text>
                </Button>
              </Box>
            )
          })}
        </Box>
      </Box>
    )
  })
}
