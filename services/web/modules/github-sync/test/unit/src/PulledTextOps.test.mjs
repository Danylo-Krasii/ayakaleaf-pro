import { describe, expect, it } from 'vitest'
import { getPulledTextOps } from '../../../app/src/PulledTextOps.mjs'

function merge(base, live, pulled) {
  return getPulledTextOps(base, live, pulled).reduce(
    (text, { i = '', d = '', p }) => {
      expect(text.slice(p, p + d.length)).to.equal(d)
      return text.slice(0, p) + i + text.slice(p + d.length)
    },
    live
  )
}

describe('PulledTextOps', function () {
  it('keeps the text that was typed since the export', function () {
    const base = 'line 1\nline 2\nline 3\n'
    const live = 'line 1\nline 2 typed here\nline 3\nnew end\n'
    const pulled = 'line 1 from GitHub\nline 2\nline 3\nadded on GitHub\n'
    const text = merge(base, live, pulled)
    expect(text).to.include('1 from GitHub')
    expect(text).to.include('2 typed here')
    expect(text).to.include('new end')
    expect(text).to.include('added on GitHub')
  })

  it('changes nothing when GitHub has no change', function () {
    expect(getPulledTextOps('a\nb', 'a\nb typed', 'a\nb')).to.deep.equal([])
  })

  it('gives the text of GitHub when nobody typed', function () {
    expect(merge('a\nb', 'a\nb', 'x\nb\nc')).to.equal('x\nb\nc')
    expect(merge('a\nb', 'a\nb', '')).to.equal('')
  })

  it('keeps typed text when GitHub deleted the line before it', function () {
    expect(merge('a\nb', 'a\nb typed', 'b')).to.equal('b typed')
  })
})
