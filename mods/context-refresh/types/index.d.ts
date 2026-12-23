/** When the last turn of a large conversation ended (at: 0 while a turn runs), for the idle refresh. */
export type IdleSince = { at: number; tokens: number }

declare module 'claude-code' {
  interface PluginState {
    'context-refresh': { idleSince: IdleSince }
  }
}
