import { sortBy } from 'lodash'
import { Selection } from '../services/types/selection'
import { UpdateRange, Version } from '../services/types/update'
import { updateRangeUnion } from './range'

export const isTicked = (selection: Selection, fromV: Version) =>
  Boolean(selection.ticked?.some(range => range.fromV === fromV))

export function toggleTicked(
  selection: Selection,
  range: UpdateRange
): Selection {
  const others = (selection.ticked ?? []).filter(
    ({ fromV }) => fromV !== range.fromV
  )
  const ticked = isTicked(selection, range.fromV) ? others : [...others, range]
  const shown = ticked.length > 0 ? ticked : [range]
  return withLoadedFiles(selection, {
    updateRange: shown.reduce(updateRangeUnion),
    comparing: shown.length > 1,
    ticked: ticked.length > 0 ? ticked : undefined,
    files: [],
    previouslySelectedPathname: selection.previouslySelectedPathname,
  })
}

export const withLoadedFiles = (selection: Selection, next: Selection) =>
  showsSameChanges(selection, next)
    ? {
        ...next,
        files: selection.files,
        isPaperChanged: selection.isPaperChanged,
        selectedFile: selection.selectedFile,
      }
    : next

const showsSameChanges = (a: Selection, b: Selection) =>
  a.updateRange?.fromV === b.updateRange?.fromV &&
  a.updateRange?.toV === b.updateRange?.toV &&
  onlyTickedParam(a) === onlyTickedParam(b)

export function onlyTickedParam(selection: Selection) {
  const ranges: [Version, Version][] = []
  for (const { fromV, toV } of sortBy(selection.ticked, 'fromV')) {
    const last = ranges[ranges.length - 1]
    if (last && last[1] === fromV) {
      last[1] = toV
    } else {
      ranges.push([fromV, toV])
    }
  }
  return ranges.length > 1
    ? ranges.map(range => range.join('-')).join(',')
    : undefined
}
