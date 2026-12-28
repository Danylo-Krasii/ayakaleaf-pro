import core from 'overleaf-editor-core'
import diff from 'overleaf-editor-core/lib/diff_as_text_operation.js'

const { StringFileData, TextOperation } = core
const { diffAsTextOperation } = diff

// The changes from `base` to `pulled`, as ShareJS ops on `live`: text that was
// typed since `base` stays
export function getPulledTextOps(base, live, pulled) {
  if (live === pulled) return []
  const file = new StringFileData(base)
  const [, operation] = TextOperation.transform(
    diffAsTextOperation(file, live),
    diffAsTextOperation(file, pulled)
  )

  const ops = []
  let read = 0
  let position = 0
  for (const part of operation.toJSON().textOperation) {
    if (typeof part === 'string') {
      ops.push({ i: part, p: position })
      position += part.length
    } else if (part < 0) {
      ops.push({ d: live.slice(read, read - part), p: position })
      read -= part
    } else {
      read += part
      position += part
    }
  }
  return ops
}
