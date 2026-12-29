import { expect } from 'chai'
import { PdfCache, ReadPdf } from '../../frontend/js/utils/pdf-cache'

describe('compiled PDFs of the history', function () {
  it('closes the PDF that nobody used for the longest time', function () {
    const closed: number[] = []
    const cache = new PdfCache()
    const add = (version: number) =>
      cache.add(version, {
        content: { version },
        close: () => closed.push(version),
      } as unknown as ReadPdf)

    add(9)
    add(1)
    add(2)
    expect(cache.get(9)).to.deep.equal({ version: 9 })
    add(3)
    expect(closed).to.deep.equal([1])
    expect(cache.has(1)).to.equal(false)
    cache.clear()
    expect(closed).to.have.members([1, 2, 3, 9])
  })
})
