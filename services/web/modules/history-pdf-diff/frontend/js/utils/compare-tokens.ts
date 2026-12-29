import { diffArrays } from 'diff'

export type Match = [left: number, right: number]

export const PICTURE_KEY = '\u0000picture'

const GRAM_SIZE = 4
const MIN_MOVED_RUN = 6
const MAX_EDIT_LENGTH = 2000
const LONG_GAP = 1000
const MIN_LONELY_RUN = 3
const LONELY_DISTANCE = 6
const NUMBERED_THING =
  /^\(?(figures?|figs?\.?|tables?|tab\.|sections?|secs?\.|equations?|eqs?\.?|algorithms?|theorems?|lemmas?|chapters?|appendix|рис\.|рисун\p{L}+|табл\.|таблиц\p{L}+|розділ\p{L}*|підрозділ\p{L}*|формул\p{L}+)$/iu

export const isPicture = (key: string) => key.startsWith(PICTURE_KEY)

type Block = { left: number; right: number; length: number }

function uniqueGrams(keys: string[], gramSize: number) {
  const grams = new Map<string, number>()
  keys.forEach((key, i) => {
    const size = isPicture(key) ? 1 : gramSize
    if (i + size > keys.length) return
    const gram = keys.slice(i, i + size).join('\u0001')
    grams.set(gram, grams.has(gram) ? -1 : i)
  })
  return grams
}

function findBlocks(left: string[], right: string[], gramSize: number) {
  const rightGrams = uniqueGrams(right, gramSize)
  const lastOnDiagonal = new Map<number, Block>()
  const blocks: Block[] = []
  for (const [gram, i] of uniqueGrams(left, gramSize)) {
    const j = rightGrams.get(gram) ?? -1
    if (i < 0 || j < 0) continue
    const end = i + (isPicture(left[i]) ? 1 : gramSize)
    const last = lastOnDiagonal.get(j - i)
    if (last && i <= last.left + last.length) {
      last.length = Math.max(last.length, end - last.left)
    } else {
      const block = { left: i, right: j, length: end - i }
      blocks.push(block)
      lastOnDiagonal.set(j - i, block)
    }
  }
  return blocks
}

function heaviestChain(blocks: Block[], weights: number[]) {
  const sums = [0]
  weights.forEach((weight, i) => sums.push(sums[i] + weight))
  const best: number[] = []
  const previous: number[] = []
  let heaviest = -1
  blocks.forEach((block, b) => {
    const end = block.left + block.length
    best[b] = sums[end] - sums[block.left]
    previous[b] = -1
    for (let a = 0; a < b; a++) {
      const { left, right, length } = blocks[a]
      if (right >= block.right || left >= block.left) continue
      const overlap = Math.max(
        0,
        left + length - block.left,
        right + length - block.right
      )
      if (overlap >= block.length) continue
      const total = best[a] + sums[end] - sums[block.left + overlap]
      if (total > best[b]) {
        best[b] = total
        previous[b] = a
      }
    }
    if (heaviest < 0 || best[b] > best[heaviest]) heaviest = b
  })
  const chain = new Set<Block>()
  for (let b = heaviest; b >= 0; b = previous[b]) chain.add(blocks[b])
  return chain
}

function diffMatches(left: string[], right: string[]) {
  const matches: Match[] = []
  let i = 0
  let j = 0
  const options = { maxEditLength: MAX_EDIT_LENGTH }
  for (const { added, removed, value } of diffArrays(left, right, options) ??
    []) {
    if (!added && !removed) {
      value.forEach((_, k) => matches.push([i + k, j + k]))
    }
    if (!added) i += value.length
    if (!removed) j += value.length
  }
  return matches
}

function align(
  left: string[],
  right: string[],
  weights: number[],
  gramSize: number
) {
  const partner = new Map<number, number>()
  const usedRight = new Set<number>()
  const claim = (i: number, j: number) => {
    const isFree =
      i >= 0 &&
      j >= 0 &&
      i < left.length &&
      left[i] === right[j] &&
      !partner.has(i) &&
      !usedRight.has(j)
    if (isFree) {
      partner.set(i, j)
      usedRight.add(j)
    }
    return isFree
  }
  const claimAround = (first: Match, last: Match) => {
    const run: Match[] = []
    for (let k = 1; claim(first[0] - k, first[1] - k); k++) {
      run.push([first[0] - k, first[1] - k])
    }
    for (let k = 1; claim(last[0] + k, last[1] + k); k++) {
      run.push([last[0] + k, last[1] + k])
    }
    return run
  }

  const blocks = findBlocks(left, right, gramSize)
  const chain = heaviestChain(blocks, weights)
  const matches: Match[] = []
  for (const { left: i, right: j, length } of blocks.filter(block =>
    chain.has(block)
  )) {
    for (let k = 0; k < length; k++) {
      if (claim(i + k, j + k)) matches.push([i + k, j + k])
    }
  }
  const moved: Match[] = []
  if (gramSize === GRAM_SIZE) {
    const others = blocks
      .filter(block => !chain.has(block))
      .sort((a, b) => b.length - a.length)
    for (const { left: i, right: j, length } of others) {
      const free: Match[] = []
      for (let k = 0; k < length; k++) {
        if (!partner.has(i + k) && !usedRight.has(j + k)) {
          free.push([i + k, j + k])
        }
      }
      for (const run of toRuns(free)) {
        const isBlock =
          run.length >= MIN_MOVED_RUN || run.some(([k]) => isPicture(left[k]))
        if (!isBlock) continue
        run.forEach(([k, l]) => claim(k, l))
        moved.push(...run)
      }
    }
  }
  for (const list of [matches, moved]) {
    for (const run of toRuns(list)) {
      list.push(...claimAround(run[0], run[run.length - 1]))
    }
  }
  matches.sort((a, b) => a[0] - b[0])

  const gaps: Match[] = []
  let last: Match = [-1, -1]
  for (const next of [...matches, [left.length, right.length] as Match]) {
    const freeLeft = range(last[0] + 1, next[0]).filter(i => !partner.has(i))
    const freeRight = range(last[1] + 1, next[1]).filter(j => !usedRight.has(j))
    last = next
    if (freeLeft.length === 0 || freeRight.length === 0) continue
    const leftKeys = freeLeft.map(i => left[i])
    const rightKeys = freeRight.map(j => right[j])
    const found =
      gramSize > 1 && leftKeys.length + rightKeys.length > LONG_GAP
        ? align(
            leftKeys,
            rightKeys,
            freeLeft.map(i => weights[i]),
            1
          ).matches
        : diffMatches(leftKeys, rightKeys)
    for (const [k, l] of found) gaps.push([freeLeft[k], freeRight[l]])
  }
  return {
    matches: [...matches, ...gaps].sort((a, b) => a[0] - b[0]),
    moved,
  }
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k)

function unmatched(length: number, matched: number[]) {
  const seen = new Set(matched)
  return range(0, length).filter(i => !seen.has(i))
}

function toRuns(matches: Match[]) {
  const runs: Match[][] = []
  for (const match of matches) {
    const run = runs[runs.length - 1]
    const last = run?.[run.length - 1]
    if (last && match[0] === last[0] + 1 && match[1] === last[1] + 1) {
      run.push(match)
    } else {
      runs.push([match])
    }
  }
  return runs
}

function dropLonelyRuns(matches: Match[], end: Match) {
  let last: Match = [-1, -1]
  const runs = toRuns(matches)
  return runs.flatMap((run, index) => {
    const next = runs[index + 1]?.[0] ?? end
    const first = run[0]
    const final = run[run.length - 1]
    const before = first[0] - last[0] + first[1] - last[1] - 2
    const after = next[0] - final[0] + next[1] - final[1] - 2
    last = final
    return run.length < MIN_LONELY_RUN &&
      Math.min(before, after) >= LONELY_DISTANCE
      ? []
      : run
  })
}

export function compareTokens(
  left: string[],
  right: string[],
  weights = left.map(() => 1)
) {
  const aligned = align(left, right, weights, GRAM_SIZE)
  const { moved } = aligned
  const matches = dropLonelyRuns(aligned.matches, [left.length, right.length])
  const kept = [...matches, ...moved]
  return {
    matches,
    moved,
    removed: unmatched(
      left.length,
      kept.map(match => match[0])
    ),
    added: unmatched(
      right.length,
      kept.map(match => match[1])
    ),
  }
}

export function pairInGaps(
  matches: Match[],
  leftCandidates: number[],
  rightCandidates: number[]
): Match[] {
  const pairs: Match[] = []
  let k = 0
  let l = 0
  for (const [nextI, nextJ] of [...matches, [Infinity, Infinity] as Match]) {
    while (leftCandidates[k] < nextI && rightCandidates[l] < nextJ) {
      pairs.push([leftCandidates[k++], rightCandidates[l++]])
    }
    while (leftCandidates[k] < nextI) k++
    while (rightCandidates[l] < nextJ) l++
  }
  return pairs
}

export function isNumbering(text: string, previous: string, isLink: boolean) {
  return (
    /\d/.test(text) &&
    (isLink ||
      /^[([]\d+[a-z]?[)\]][.,;:]?$/.test(text) ||
      NUMBERED_THING.test(previous))
  )
}
