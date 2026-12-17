import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'waldo-mode',
  component: 'Pane',
  requestId: 'waldo',
  props: { title: '왈도 모드', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('패널이 모든 화면에서 그려지고 한도를 보여 준다', async ($, on) => {
  on('command.register', () => ({ value: { command: 'waldo' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('store.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: Date.now() - 600_000, context: { window: 200000, percent: 30 }, rateLimits: [{ kind: 'five_hour', percentUsed: 62 }] },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /왈도 모드/ }))?.text).toContain('왈도 모드')
    expect((await ui.find({ type: 'Text', text: /판매글 가격/ }))).toBeTruthy()
    await ui.unmount()
  }
})
