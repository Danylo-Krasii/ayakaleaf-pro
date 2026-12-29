import { countBy, maxBy } from 'lodash'
import type {
  PDFDocumentProxy,
  PDFPageProxy,
} from 'pdfjs-dist/types/src/display/api'
import {
  PDFJS,
  loadPdfDocumentFromUrl,
} from '@/features/pdf-preview/util/pdf-js'
import { generatePdfCachingTransportFactory } from '@/features/pdf-preview/util/pdf-caching-transport'
import type { PDFFile } from '@ol-types/compile'
import {
  compareTokens,
  isNumbering,
  isPicture,
  Match,
  pairInGaps,
  PICTURE_KEY,
} from './compare-tokens'
import type { Row } from './find-breaks'
import type { PdfCache, ReadPdf } from './pdf-cache'
import { Chunk, placeBands, toChunks } from './place-bands'
import { Box, PdfContent, readPdf, Token } from './read-pdf'

export type Side = 'before' | 'after'

export type Versions = {
  projectId: string
  fromV: number
  toV: number
}

export type Mark = Box & { kind: 'text' | 'number' | 'picture' }

export type Strip = {
  doc: PDFDocumentProxy | null
  pages: PDFPageProxy[]
  chunks: Chunk[]
  marks: Mark[]
  rows: Row[]
}

export type PdfComparison = {
  before: Strip
  after: Strip
  left: number
  width: number
  height: number
  hasOldPaper: boolean
}

const NO_PAPER: PdfContent = {
  doc: null,
  pages: [],
  bands: [],
  tokens: [],
  left: Infinity,
  right: -Infinity,
}
const MAX_WORD_GAP = 8
const FLOAT_WEIGHT = 0.1
const CHANGED_LEVEL = 64
const MAX_CHANGED_PIXELS = 8
const RANGE_CHUNK_SIZE = 128 * 1024

export class NoPdfError extends Error {
  constructor(public side: Side) {
    super(`no PDF of the version ${side} the changes`)
  }
}

const createTransport = generatePdfCachingTransportFactory()

async function compile(
  { projectId, fromV, toV }: Versions,
  side: Side,
  signal: AbortSignal
): Promise<PDFFile | null> {
  const query = new URLSearchParams({ from: `${fromV}`, to: `${toV}` })
  const response = await fetch(
    `/project/${projectId}/history-pdf/${side}?${query}`,
    { signal }
  )
  if (!response.ok && response.status !== 422) {
    throw new Error(`HTTP status ${response.status}`)
  }
  const { status, pdfFile } = await response.json()
  if (!pdfFile) {
    if (side === 'before' && status === 'no-main-file') return null
    throw new NoPdfError(side)
  }
  return pdfFile
}

async function readPdfFile(
  pdfFile: PDFFile,
  signal: AbortSignal
): Promise<ReadPdf> {
  const abortController = new AbortController()
  const port = new Worker(
    /* webpackChunkName: "pdf-worker" */
    new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url)
  )
  const close = () => {
    abortController.abort()
    port.terminate()
  }
  signal.addEventListener('abort', close)
  const worker = new PDFJS.PDFWorker({ port: port as never })

  const url = new URL(pdfFile.url, window.location.origin).href
  try {
    const content = await new Promise<PdfContent>((resolve, reject) => {
      const range = createTransport({
        url,
        pdfFile,
        abortController,
        handleFetchError: reject,
      })
      loadPdfDocumentFromUrl(url, {
        range,
        rangeChunkSize: RANGE_CHUNK_SIZE,
        worker,
      })
        .promise.then(doc => readPdf(doc, signal))
        .then(resolve, reject)
    })
    return { content, close }
  } catch (error) {
    close()
    throw error
  } finally {
    signal.removeEventListener('abort', close)
  }
}

export function samePicture(a: ImageData, b: ImageData) {
  if (Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1) {
    return false
  }
  const width = Math.min(a.width, b.width)
  const height = Math.min(a.height, b.height)
  let changed = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * a.width + x)
      const j = 4 * (y * b.width + x)
      if (
        Math.abs(a.data[i] - b.data[j]) > CHANGED_LEVEL ||
        Math.abs(a.data[i + 1] - b.data[j + 1]) > CHANGED_LEVEL ||
        Math.abs(a.data[i + 2] - b.data[j + 2]) > CHANGED_LEVEL
      ) {
        if (++changed > MAX_CHANGED_PIXELS) return false
      }
    }
  }
  return true
}

function toKeys(contents: PdfContent[]) {
  const known: ImageData[] = []
  return contents.map(({ tokens }) =>
    tokens.map(({ text, link, picture }, index) => {
      if (!picture) {
        const key = text.replace(/[-\u00ad\u2010\u2011]/g, '') || text
        return isNumbering(text, tokens[index - 1]?.text ?? '', !!link)
          ? `\u0002${key.replace(/\d+/g, '#')}`
          : key
      }
      let id = known.findIndex(other => samePicture(other, picture))
      if (id < 0) id = known.push(picture) - 1
      return `${PICTURE_KEY}${id}`
    })
  )
}

function toWeights({ tokens }: PdfContent) {
  const sizes = tokens.map(token => token.size)
  const bodySize = maxBy(Object.entries(countBy(sizes)), 1)?.[0]
  return sizes.map(size => (`${size}` === bodySize ? 1 : FLOAT_WEIGHT))
}

const isListNumber = (tokens: Token[], index: number) =>
  /^\d+\.$/.test(tokens[index].text) &&
  tokens[index - 1]?.boxes.at(-1)?.band !== tokens[index].boxes[0].band

function toStrip(
  { doc, pages, bands, tokens }: PdfContent,
  positions: number[],
  changed: number[],
  renumbered: Set<number>
): Strip {
  const marks: Mark[] = []
  for (const index of [...changed, ...renumbered].sort((a, b) => a - b)) {
    const { boxes, picture } = tokens[index]
    for (const { band, ...box } of boxes) {
      const mark: Mark = {
        ...box,
        y: positions[band] + box.y - bands[band].top,
        kind: picture ? 'picture' : renumbered.has(index) ? 'number' : 'text',
      }
      const last = marks[marks.length - 1]
      const gap = last ? mark.x - last.x - last.width : -1
      if (
        mark.kind === 'text' &&
        last?.kind === 'text' &&
        Math.abs(last.y - mark.y) < 1 &&
        gap > -2 &&
        gap < MAX_WORD_GAP
      ) {
        last.width = mark.x + mark.width - last.x
      } else {
        marks.push(mark)
      }
    }
  }
  return {
    doc,
    pages,
    chunks: toChunks(bands, positions),
    marks,
    rows: bands.map(({ top, bottom }, index) => ({
      top: positions[index],
      bottom: positions[index] + bottom - top,
    })),
  }
}

export async function comparePdfs(
  versions: Versions,
  cache: PdfCache,
  signal: AbortSignal,
  onCompiled: () => void
): Promise<PdfComparison> {
  let lastCompile: Promise<unknown> = Promise.resolve()
  const contents = await Promise.all(
    (['before', 'after'] as const).map(async side => {
      const version = side === 'before' ? versions.fromV : versions.toV
      const known = cache.get(version)
      if (known) return known

      const compiling = lastCompile.then(() => compile(versions, side, signal))
      lastCompile = compiling
      const file = await compiling
      if (lastCompile === compiling) onCompiled()
      if (!file) return NO_PAPER

      const pdf = await readPdfFile(file, signal)
      cache.add(version, pdf)
      return pdf.content
    })
  )
  const [before, after] = contents
  const [beforeKeys, afterKeys] = toKeys(contents)
  const { matches, moved, removed, added } = compareTokens(
    beforeKeys,
    afterKeys,
    toWeights(before)
  )
  const samePlace = [
    ...matches,
    ...pairInGaps(
      matches,
      removed.filter(i => isPicture(beforeKeys[i])),
      added.filter(j => isPicture(afterKeys[j]))
    ),
  ].sort((a, b) => a[0] - b[0])
  const { leftY, rightY, height } = placeBands(
    before.bands,
    after.bands,
    samePlace.map(([i, j]) => [
      before.tokens[i].boxes[0].band,
      after.tokens[j].boxes[0].band,
    ])
  )
  const renumbered: Match[] = [
    ...[...matches, ...moved].filter(
      ([i, j]) =>
        beforeKeys[i].startsWith('\u0002') &&
        before.tokens[i].text !== after.tokens[j].text
    ),
    ...pairInGaps(
      matches,
      removed.filter(i => isListNumber(before.tokens, i)),
      added.filter(j => isListNumber(after.tokens, j))
    ),
  ]
  const oldNumbers = new Set(renumbered.map(pair => pair[0]))
  const newNumbers = new Set(renumbered.map(pair => pair[1]))
  const left = Math.min(before.left, after.left)
  const hasOldPaper = before.doc !== null
  return {
    before: toStrip(
      before,
      leftY,
      removed.filter(i => !oldNumbers.has(i)),
      oldNumbers
    ),
    after: toStrip(
      after,
      rightY,
      hasOldPaper ? added.filter(j => !newNumbers.has(j)) : [],
      newNumbers
    ),
    left,
    width: Math.max(before.right, after.right) - left,
    height,
    hasOldPaper,
  }
}
