// The file in the pane, as it was when the tool was called.
export type Page = { path: string; text: string }

declare module 'claude-code' {
  interface PluginState {
    preview: {
      page: Page | null
    }
  }
}
