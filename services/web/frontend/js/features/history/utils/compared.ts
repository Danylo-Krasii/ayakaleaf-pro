import { sortBy } from 'lodash'
import { Selection } from '../services/types/selection'
import { UpdateRange, Version } from '../services/types/update'

export const isCompared = (selection: Selection, fromV: Version) =>
  Boolean(selection.compared?.some(range => range.fromV === fromV))

const withLoadedFiles = (selection: Selection, next: Selection) =>
  selection.updateRange?.fromV === next.updateRange?.fromV &&
  selection.updateRange?.toV === next.updateRange?.toV
    ? {
        ...next,
        files: selection.files,
        isPaperChanged: selection.isPaperChanged,
        selectedFile: selection.selectedFile,
      }
    : next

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

export function selectVersion(
  selection: Selection,
  range: UpdateRange,
  newest: UpdateRange
): Selection {
  if (range.toV >= newest.toV) {
    return {
      updateRange: range,
      comparing: false,
      files: [],
      previouslySelectedPathname: selection.previouslySelectedPathname,
    }
  }
  return {
    ...setCompared(selection, [range, newest]),
    compared: undefined,
    clicked: range.fromV,
  }
}

export const viewedVersion = ({ updateRange, clicked }: Selection) =>
  updateRange &&
  (clicked == null
    ? { version: updateRange.toV, timestamp: updateRange.toVTimestamp }
    : { version: updateRange.fromV, timestamp: updateRange.fromVTimestamp })
