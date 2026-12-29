import { expect } from 'chai'
import { PdfCache, ReadPdf } from '../../frontend/js/utils/pdf-cache'

const versions = (fromV: number, toV: number, only?: string) => ({
  projectId: 'project',
  fromV,
  toV,
  only,
})

describe('compiled PDFs of the history', function () {
  let closed: string[]
  const pdf = (name: string) =>
    ({ content: { name }, close: () => closed.push(name) }) as unknown as ReadPdf

  beforeEach(function () {
    closed = []
  })

  it('uses the PDF of a version on both sides', function () {
    const cache = new PdfCache()
    cache.add(versions(3, 9), 'after', pdf('9'))
    cache.add(versions(3, 9), 'before', pdf('3'))
    expect(cache.hasBoth(versions(3, 9))).to.equal(true)
    expect(cache.get(versions(9, 12), 'before')).to.deep.equal({ name: '9' })
    expect(cache.hasBoth(versions(9, 12))).to.equal(false)
  })

  it('does not mix a version with the same version without ticked changes', function () {
    const cache = new PdfCache()
    cache.add(versions(3, 9), 'before', pdf('3'))
    expect(cache.get(versions(3, 9, '3-4,8-9'), 'before')).to.equal(undefined)
  })

  it('closes the PDF that nobody used for the longest time', function () {
    const cache = new PdfCache()
    cache.add(versions(1, 9), 'after', pdf('9'))
    cache.add(versions(1, 9), 'before', pdf('1'))
    cache.add(versions(2, 9), 'before', pdf('2'))
    cache.get(versions(3, 9), 'after')
    cache.add(versions(3, 9), 'before', pdf('3'))
    expect(closed).to.deep.equal(['1'])
    cache.clear()
    expect(closed).to.have.members(['1', '2', '3', '9'])
  })
})
