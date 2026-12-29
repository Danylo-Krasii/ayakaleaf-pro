import { expect } from 'chai'
import { findBreaks } from '../../frontend/js/utils/find-breaks'

const row = (top: number, bottom: number) => ({ top, bottom })

describe('page breaks of the exported comparison', function () {
  it('needs one page for a short comparison', function () {
    expect(findBreaks([[row(0, 90)]], 90, 100)).to.deep.equal([[0], [90]])
  })

  it('breaks each column before the line that does not fit', function () {
    const left = [row(0, 60), row(60, 95), row(95, 130)]
    const right = [row(0, 60), row(60, 97), row(110, 130)]
    expect(findBreaks([left, right], 130, 100)).to.deep.equal([
      [0, 0],
      [95, 100],
      [130, 130],
    ])
  })

  it('starts the next page at the column that is behind', function () {
    const left = [row(0, 70), row(70, 150), row(150, 180)]
    const right = [row(0, 99), row(99, 175), row(175, 180)]
    expect(findBreaks([left, right], 180, 100)).to.deep.equal([
      [0, 0],
      [70, 99],
      [150, 99],
      [180, 180],
    ])
  })

  it('cuts only a row that is higher than the page', function () {
    const rows = [row(0, 30), row(30, 131)]
    expect(findBreaks([rows], 131, 100)).to.deep.equal([
      [0],
      [30],
      [130],
      [131],
    ])
  })
})
