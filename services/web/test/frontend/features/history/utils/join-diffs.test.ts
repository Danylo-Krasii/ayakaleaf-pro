import { expect } from 'chai'
import { joinDiffs } from '../../../../../frontend/js/features/history/utils/join-diffs'
import { Highlight } from '../../../../../frontend/js/features/history/services/types/doc'

describe('joinDiffs', function () {
  it('moves the highlights to their place in the joined text', function () {
    const highlight = (from: number, to: number) =>
      ({ type: 'addition', range: { from, to } }) as Highlight
    const { doc, highlights, fileHeaders } = joinDiffs([
      { pathname: 'a.tex', doc: 'one two', highlights: [highlight(4, 7)] },
      { pathname: 'b.tex', doc: 'three', highlights: [highlight(0, 5)] },
    ])
    expect(
      highlights.map(({ range }) => doc.slice(range.from, range.to))
    ).to.deep.equal(['two', 'three'])
    expect(fileHeaders?.map(header => header.pathname)).to.deep.equal([
      'a.tex',
      'b.tex',
    ])
  })
})
