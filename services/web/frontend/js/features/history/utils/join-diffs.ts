import { FileHeader, Highlight } from '../services/types/doc'

type FileDocDiff = Omit<FileHeader, 'from'> & {
  doc: string
  highlights: Highlight[]
}

export function joinDiffs(files: FileDocDiff[]) {
  let doc = ''
  const highlights: Highlight[] = []
  const fileHeaders: FileHeader[] = []

  for (const file of files) {
    if (fileHeaders.length > 0) doc += '\n'
    const from = doc.length
    fileHeaders.push({
      pathname: file.pathname,
      operation: file.operation,
      from,
    })
    doc += file.doc
    for (const highlight of file.highlights) {
      highlights.push({
        ...highlight,
        range: {
          from: highlight.range.from + from,
          to: highlight.range.to + from,
        },
      })
    }
  }

  return { doc, highlights, fileHeaders }
}
