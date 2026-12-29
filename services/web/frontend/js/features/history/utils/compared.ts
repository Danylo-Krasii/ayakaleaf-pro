import { sortBy } from 'lodash'
import { Selection } from '../services/types/selection'
import { UpdateRange, Version } from '../services/types/update'
import { withLoadedFiles } from './ticked'

export const isCompared = (selection: Selection, fromV: Version) =>
  Boolean(selection.compared?.some(range => range.fromV === fromV))

export function setCompared(
  selection: Selection,
  compared: UpdateRange[]
): Selection {
  const [older, newer] = sortBy(compared, 'toV')
  return withLoadedFiles(selection, {
    updateRange: newer
      ? {
          fromV: older.toV,
          toV: newer.toV,
          fromVTimestamp: older.toVTimestamp,
          toVTimestamp: newer.toVTimestamp,
        }
      : (older ?? selection.updateRange),
    comparing: Boolean(newer),
    compared,
    files: [],
    previouslySelectedPathname: selection.previouslySelectedPathname,
  })
}

export function toggleCompared(selection: Selection, range: UpdateRange) {
  const compared = selection.compared ?? []
  return setCompared(
    selection,
    isCompared(selection, range.fromV)
      ? compared.filter(({ fromV }) => fromV !== range.fromV)
      : [...compared.slice(0, 1), range]
  )
}
