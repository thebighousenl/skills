export type Table = { rows: string[][] }

const DELIMITER = /^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

const cells = (line: string) =>
  line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'))

// Splits markdown into its tables, header row first, and the text between them. A table in a code fence is text.
export function splitTables(text: string): (string | Table)[] {
  const parts: (string | Table)[] = []
  const lines = text.split('\n')
  let prose: string[] = []
  let fence = ''
  const flush = () => {
    if (prose.some(l => l.trim())) parts.push(prose.join('\n'))
    prose = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1]
    if (mark && !fence) fence = mark
    else if (mark && line.trim() === mark && mark.startsWith(fence)) fence = ''
    const next = lines[i + 1] ?? ''
    const isHeader = !fence && /^ {0,3}\S/.test(line) && line.includes('|') && next.includes('|') && DELIMITER.test(next)
    if (!isHeader || cells(line).length !== cells(next).length) {
      prose.push(line)
      continue
    }
    flush()
    const rows = [cells(line)]
    for (i += 2; i < lines.length && lines[i]!.includes('|'); i++) rows.push(cells(lines[i]!))
    i--
    // As markdown does: a short row gets empty cells, a long one loses the rest.
    parts.push({ rows: rows.map(row => rows[0]!.map((_, c) => row[c] ?? '')) })
  }
  flush()
  return parts
}

// Column widths that fit in `room`: a narrow column keeps its own width, the wide ones share the rest evenly.
export function fitColumns(rows: string[][], room: number): number[] {
  const wanted = rows[0]!.map((_, c) => Math.max(1, ...rows.map(row => row[c]!.replace(/\*\*|`/g, '').length)))
  const widths: number[] = []
  let left = room
  const byWidth = wanted.map((_, c) => c).sort((a, b) => wanted[a]! - wanted[b]!)
  byWidth.forEach((c, done) => {
    widths[c] = Math.max(1, Math.min(wanted[c]!, Math.floor(left / (wanted.length - done))))
    left -= widths[c]!
  })
  return widths
}
