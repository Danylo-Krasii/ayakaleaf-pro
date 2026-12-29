import { expect } from 'chai'
import {
  isCompared,
  selectVersion,
  setCompared,
  toggleCompared,
  viewedVersion,
} from '../../../../../frontend/js/features/history/utils/compared'
import { isVersionSelected } from '../../../../../frontend/js/features/history/utils/history-details'
import { Selection } from '../../../../../frontend/js/features/history/services/types/selection'

const range = (fromV: number, toV: number) => ({
  fromV,
  toV,
  fromVTimestamp: toV * 10,
  toVTimestamp: toV * 10,
})
const newest = range(8, 9)
const file = { pathname: 'main.tex', editable: true }
const viewed: Selection = {
  updateRange: newest,
  comparing: false,
  files: [file],
  isPaperChanged: true,
  selectedFile: file,
  previouslySelectedPathname: 'main.tex',
}

describe('compared versions', function () {
  it('starts with the newest version and keeps its loaded files', function () {
    const start = setCompared(viewed, [newest])
    expect(start.comparing).to.equal(false)
    expect(start.files).to.deep.equal([file])
    expect(start.isPaperChanged).to.equal(true)
    expect(start.selectedFile).to.equal(file)
  })

  it('compares the text after the older version with the text after the newer one', function () {
    const selection = toggleCompared(setCompared(viewed, [newest]), range(3, 5))
    expect(selection.comparing).to.equal(true)
    expect(selection.updateRange).to.deep.equal({
      fromV: 5,
      toV: 9,
      fromVTimestamp: 50,
      toVTimestamp: 90,
    })
    expect(selection.files).to.deep.equal([])
    expect(isVersionSelected(selection, 3, 5)).to.equal('selected')
    expect(isVersionSelected(selection, 5, 8)).to.equal(null)
  })

  it('replaces the second version when a third one is selected', function () {
    const selection = [range(3, 5), range(1, 2)].reduce(
      toggleCompared,
      setCompared(viewed, [newest])
    )
    expect(selection.updateRange).to.include({ fromV: 2, toV: 9 })
    expect(isCompared(selection, 3)).to.equal(false)
  })

  it('compares two older versions after the newest one is taken out', function () {
    const selection = [range(3, 5), newest, range(1, 2)].reduce(
      toggleCompared,
      setCompared(viewed, [newest])
    )
    expect(selection.updateRange).to.include({ fromV: 2, toV: 5 })
    expect(isCompared(selection, 8)).to.equal(false)
  })

  it('shows the last version when none is left', function () {
    const selection = toggleCompared(setCompared(viewed, [newest]), newest)
    expect(selection.compared).to.deep.equal([])
    expect(selection.updateRange).to.deep.equal(newest)
    expect(selection.comparing).to.equal(false)
  })

  it('compares a clicked version with the newest one', function () {
    const selection = selectVersion(viewed, range(3, 5), newest)
    expect(selection.updateRange).to.include({ fromV: 5, toV: 9 })
    expect(selection.compared).to.equal(undefined)
    expect(viewedVersion(selection)).to.deep.equal({
      version: 5,
      timestamp: 50,
    })
    expect(isVersionSelected(selection, 3, 5)).to.equal('selected')
    expect(isVersionSelected(selection, 5, 8)).to.equal('aboveSelected')
    expect(isVersionSelected(selection, 1, 3)).to.equal('belowSelected')
  })

  it('shows the own change of the newest version', function () {
    const selection = selectVersion(
      selectVersion(viewed, range(3, 5), newest),
      newest,
      newest
    )
    expect(selection.updateRange).to.deep.equal(newest)
    expect(selection.comparing).to.equal(false)
    expect(viewedVersion(selection)?.version).to.equal(9)
    expect(isVersionSelected(selection, 8, 9)).to.equal('selected')
  })
})
