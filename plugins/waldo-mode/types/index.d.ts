export type WaldoDone = string[]
export type WaldoNote = { id: string; text: string; at: number }
export type WaldoLimit = { kind: string; percent: number; resetsAt?: string }
export type WaldoUsage = { context?: number; cost?: number; limits: WaldoLimit[]; startedAt: number; checkedAt: number }

declare module 'claude-code' {
  interface PluginState {
    'waldo-mode': {
      done: Shaped<WaldoDone>
      notes: Shaped<WaldoNote[]>
      usage: Shaped<WaldoUsage | null>
      warned: Shaped<number>
    }
  }
}
