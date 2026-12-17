export type WaldoDone = string[]

declare module 'claude-code' {
  interface PluginState {
    'waldo-mode': { done: Shaped<WaldoDone> }
  }
}
