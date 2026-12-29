import { expect } from 'chai'
import {
  isTicked,
  onlyTickedParam,
  toggleTicked,
} from '../../../../../frontend/js/features/history/utils/ticked'
import { Selection } from '../../../../../frontend/js/features/history/services/types/selection'

const start: Selection = {
  updateRange: null,
  comparing: false,
  files: [],
  previouslySelectedPathname: null,
}
const range = (fromV: number, toV: number) => ({
  fromV,
  toV,
  fromVTimestamp: fromV,
  toVTimestamp: toV,
})

describe('ticked changes', function () {
  it('shows the span of all ticked changes and names the ticked ones', function () {
    const selection = [range(8, 9), range(3, 5), range(5, 6)].reduce(
      toggleTicked,
      start
    )
    expect(selection.updateRange).to.include({ fromV: 3, toV: 9 })
    expect(onlyTickedParam(selection)).to.equal('3-6,8-9')
    expect(isTicked(selection, 5)).to.equal(true)
  })

  it('needs no list when the ticked changes stand side by side', function () {
    const selection = [range(3, 5), range(5, 6)].reduce(toggleTicked, start)
    expect(onlyTickedParam(selection)).to.equal(undefined)
  })

  it('keeps the loaded files when a tick does not change what is shown', function () {
    const file = { pathname: 'main.tex', editable: true }
    const open: Selection = {
      ...start,
      updateRange: range(3, 5),
      files: [file],
      isPaperChanged: true,
      selectedFile: file,
    }
    const ticked = toggleTicked(open, range(3, 5))
    expect(ticked.files).to.deep.equal([file])
    expect(ticked.isPaperChanged).to.equal(true)
    expect(ticked.selectedFile).to.equal(file)
    expect(toggleTicked(ticked, range(3, 5)).files).to.deep.equal([file])
    expect(toggleTicked(ticked, range(8, 9)).files).to.deep.equal([])
  })

  it('loads the files again when only the list of ticked changes differs', function () {
    const file = { pathname: 'main.tex', editable: true }
    const gap = [range(3, 5), range(6, 7)].reduce(toggleTicked, start)
    const filled = toggleTicked({ ...gap, files: [file] }, range(5, 6))
    expect(filled.updateRange).to.include({ fromV: 3, toV: 7 })
    expect(filled.files).to.deep.equal([])
  })

  it('keeps the last change on the screen when its tick is removed', function () {
    const once = toggleTicked(start, range(3, 5))
    const twice = toggleTicked(once, range(3, 5))
    expect(twice.ticked).to.equal(undefined)
    expect(twice.updateRange).to.include({ fromV: 3, toV: 5 })
  })
})
