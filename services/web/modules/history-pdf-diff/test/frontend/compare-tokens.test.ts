import { expect } from 'chai'
import {
  compareTokens,
  isNumbering,
  pairInGaps,
  PICTURE_KEY,
} from '../../frontend/js/utils/compare-tokens'

const words = (text: string) => text.split(' ')
const numbers = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `w${from + i}`)

describe('compareTokens', function () {
  it('finds the removed and the added words', function () {
    const left = words('the stress in the grain is small here')
    const right = words('the stress in the grain is very large here')
    const { removed, added } = compareTokens(left, right)
    expect(removed.map(i => left[i])).to.deep.equal(['small'])
    expect(added.map(j => right[j])).to.deep.equal(['very', 'large'])
  })

  it('matches every word of equal texts once and in order', function () {
    const text = words('a b a b a b c a b a b')
    expect(compareTokens(text, text).matches).to.deep.equal(
      text.map((_, i) => [i, i])
    )
  })

  it('handles an empty side', function () {
    expect(compareTokens([], ['a']).added).to.deep.equal([0])
    expect(compareTokens(['a'], []).removed).to.deep.equal([0])
  })

  it('does not report a figure that only moved with its caption', function () {
    const figure = [`${PICTURE_KEY}0`, ...words('Figure 1. The mean stress')]
    const left = [...figure, ...numbers(0, 40)]
    const right = [...numbers(0, 30), ...figure, ...numbers(30, 40)]
    const { removed, added } = compareTokens(left, right)
    expect(removed).to.deep.equal([])
    expect(added).to.deep.equal([])
  })

  it('keeps the text in line when a long table moves over it', function () {
    const table = Array.from({ length: 60 }, (_, i) => `cell${i}`)
    const text = numbers(0, 100)
    const left = [...text.slice(0, 20), ...table, ...text.slice(20)]
    const right = [...text.slice(0, 60), ...table, ...text.slice(60), 'new']
    const { matches, moved, removed, added } = compareTokens(
      left,
      right,
      left.map(word => (word.startsWith('w') ? 1 : 0.1))
    )
    expect(matches.every(([i]) => left[i].startsWith('w'))).to.equal(true)
    expect(moved).to.have.length(60)
    expect(removed).to.deep.equal([])
    expect(added.map(j => right[j])).to.deep.equal(['new'])
  })

  it('reports each word once when a repeated word is added', function () {
    const left = words('p q r s t u v w')
    const right = words('p q r s s t u v w')
    const { matches, removed, added } = compareTokens(left, right)
    expect(matches).to.have.length(8)
    expect(removed).to.deep.equal([])
    expect(added).to.have.length(1)
  })

  it('compares long texts with many changes in a short time', function () {
    const left = numbers(0, 20000)
    const right = left.map((word, i) => (i % 3 ? word : `${word}x`))
    const start = Date.now()
    const { removed, added } = compareTokens(left, right)
    expect(removed).to.have.length(6667)
    expect(added).to.have.length(6667)
    expect(Date.now() - start).to.be.below(5000)
  })

  it('pairs a changed picture with its old version', function () {
    const left = [...words('a b c'), `${PICTURE_KEY}0`, 'd']
    const right = [...words('a b c'), `${PICTURE_KEY}1`, 'd']
    const { matches, removed, added } = compareTokens(left, right)
    expect(removed).to.deep.equal([3])
    expect(added).to.deep.equal([3])
    expect(pairInGaps(matches, removed, added)).to.deep.equal([[3, 3]])
  })
  it('does not keep a lonely word as common in a rewritten text', function () {
    const left = [...numbers(0, 10), 'and', ...numbers(10, 20)]
    const right = [...numbers(20, 30), 'and', ...numbers(30, 40)]
    expect(compareTokens(left, right).matches).to.deep.equal([])
  })

  it('knows a number that LaTeX counts from a number of the author', function () {
    expect(isNumbering('(7)', 'dilation', false)).to.equal(true)
    expect(isNumbering('8(a)).', '(Figure', false)).to.equal(true)
    expect(isNumbering('10,45', 'Suquet', true)).to.equal(true)
    expect(isNumbering('3.349', 'cases', false)).to.equal(false)
    expect(isNumbering('16', 'to', false)).to.equal(false)
  })
})
