import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Page } from '../types'
import { fitColumns, splitTables } from './tables'

const PANE = 'preview'
// One drawing holds 100000 characters in all.
const MAX = 90_000
// Cells between two columns of a table.
const GAP = 2

const page = atom({ plugin: 'preview', key: 'page' } as const, null as Page | null)

// Markdown and pane titles refuse control characters; Markdown takes tab and newline.
const clean = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'show',
      description:
        'Shows a Markdown file rendered in a pane beside the chat, for the user to read. ' +
        'Call it again to replace what the pane shows, also after the file changed. Says whether the pane is visible.',
      inputSchema: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Absolute path of the Markdown file' } },
        required: ['path'],
      },
      isReadOnly: true,
      searchHint: 'preview rendered markdown file pane',
    })
    return next(e)
  })

  on('tool.run', { tool: 'mcp__preview__show' }, async ($, e) => {
    const { path } = e
    if (typeof path !== 'string' || !path.startsWith('/')) return { deny: 'preview: path must be an absolute path.' }
    let text: string
    try {
      text = await $.fs.read(path)
    } catch (error) {
      return { deny: `preview: cannot read ${path}: ${error instanceof Error ? error.message : String(error)}` }
    }
    if (text.length > MAX) return { deny: `preview: ${path} is too long to show (${text.length} characters, at most ${MAX}).` }
    await update($, page, () => ({ path, text: clean(text) }))
    const opened = await $.ui.open({ id: PANE, title: clean(path.split('/').at(-1)!).replace(/[\t\n]/g, ' ') })
    return {
      result: opened.isPlaced
        ? `The pane shows ${path}.`
        : `The pane is not visible (${opened.reason}). Give the user the path: ${path}`,
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Markdown, Text } = $.ui.resolve(e)
    const shown = await read($, page)
    if (!shown) return <Text dimColor>Nothing to preview yet.</Text>
    // The terminal's Markdown lays a table out for the whole terminal, not the pane, so tables are drawn here.
    if (e.surface !== 'terminal') return <Markdown text={shown.text} />
    const columns = e.props.bodyColumns
    return (
      <Box flexDirection="column" gap={1}>
        {splitTables(shown.text).map(part => {
          if (typeof part === 'string') return <Markdown text={part} />
          const widths = fitColumns(part.rows, columns - GAP * (part.rows[0]!.length - 1))
          return (
            <Box flexDirection="column">
              {part.rows.map((row, r) => (
                <Box flexDirection="column">
                  {r > 0 && <Text dimColor>{'─'.repeat(columns)}</Text>}
                  <Box flexDirection="row" gap={GAP}>
                    {row.map((cell, c) => (
                      <Box width={widths[c]!} flexShrink={0}>
                        {r === 0 ? <Text weight="bold">{cell.replace(/\*\*|`/g, '')}</Text> : <Markdown text={cell} />}
                      </Box>
                    ))}
                  </Box>
                </Box>
              ))}
            </Box>
          )
        })}
      </Box>
    )
  })
}
