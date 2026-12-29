import { Match } from './compare-tokens'

export type Band = { page: number; top: number; bottom: number }

export type Chunk = { page: number; top: number; height: number; y: number }

const MAX_DRIFT = 6

export function placeBands(left: Band[], right: Band[], samePlace: Match[]) {
  const leftY: number[] = []
  const rightY: number[] = []
  let yLeft = 0
  let yRight = 0
  const fill = (toLeft: number, toRight: number) => {
    while (leftY.length < toLeft) {
      const { top, bottom } = left[leftY.length]
      leftY.push(yLeft)
      yLeft += bottom - top
    }
    while (rightY.length < toRight) {
      const { top, bottom } = right[rightY.length]
      rightY.push(yRight)
      yRight += bottom - top
    }
  }

  let last: Match = [-1, -1]
  for (const place of samePlace) {
    if (place[0] <= last[0] || place[1] <= last[1]) continue
    last = place
    fill(...place)
    if (Math.abs(yLeft - yRight) > MAX_DRIFT) {
      yLeft = yRight = Math.max(yLeft, yRight)
    }
  }
  fill(left.length, right.length)
  return { leftY, rightY, height: Math.max(yLeft, yRight) }
}

export function toChunks(bands: Band[], positions: number[]) {
  const chunks: Chunk[] = []
  bands.forEach(({ page, top, bottom }, index) => {
    const last = chunks[chunks.length - 1]
    const y = positions[index]
    if (
      last?.page === page &&
      Math.abs(last.top + last.height - top) < 0.01 &&
      Math.abs(last.y + last.height - y) < 0.01
    ) {
      last.height = bottom - last.top
    } else {
      chunks.push({ page, top, height: bottom - top, y })
    }
  })
  return chunks
}
