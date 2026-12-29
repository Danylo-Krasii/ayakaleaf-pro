import { expect } from 'chai'
import { placeBands, toChunks } from '../../frontend/js/utils/place-bands'

const lines = (page: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    page,
    top: 100 + 12 * i,
    bottom: 112 + 12 * i,
  }))

describe('placeBands', function () {
  it('puts the same place at the same height after added lines', function () {
    const left = lines(0, 4)
    const right = lines(0, 6)
    const { leftY, rightY, height } = placeBands(left, right, [
      [0, 0],
      [1, 1],
      [2, 4],
      [3, 5],
    ])
    expect(leftY).to.deep.equal([0, 12, 48, 60])
    expect(rightY).to.deep.equal([0, 12, 24, 36, 48, 60])
    expect(height).to.equal(72)
    expect(toChunks(left, leftY)).to.deep.equal([
      { page: 0, top: 100, height: 24, y: 0 },
      { page: 0, top: 124, height: 24, y: 48 },
    ])
  })

  it('glues the pages without a break', function () {
    const bands = [...lines(0, 2), ...lines(1, 1)]
    const { leftY } = placeBands(bands, bands, [])
    expect(toChunks(bands, leftY)).to.deep.equal([
      { page: 0, top: 100, height: 24, y: 0 },
      { page: 1, top: 100, height: 12, y: 24 },
    ])
  })
})
