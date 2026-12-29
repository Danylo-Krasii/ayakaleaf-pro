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

  it('keeps the last change on the screen when its tick is removed', function () {
    const once = toggleTicked(start, range(3, 5))
    const twice = toggleTicked(once, range(3, 5))
    expect(twice.ticked).to.equal(undefined)
    expect(twice.updateRange).to.include({ fromV: 3, toV: 5 })
  })
})
