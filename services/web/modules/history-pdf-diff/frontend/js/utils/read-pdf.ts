import type {
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
  TextStyle,
} from 'pdfjs-dist/types/src/display/api'
import { PDFJS } from '@/features/pdf-preview/util/pdf-js'
import { Band } from './place-bands'

export type Box = { x: number; y: number; width: number; height: number }

type PageToken = {
  text: string
  boxes: Box[]
  size?: number
  link?: boolean
  picture?: ImageData
}

export interface Token extends PageToken {
  boxes: (Box & { band: number })[]
}

export type PdfContent = {
  doc: PDFDocumentProxy | null
  pages: PDFPageProxy[]
  bands: Band[]
  tokens: Token[]
  left: number
  right: number
}

type Matrix = number[]

const MIN_PICTURE_SIZE = 20
const MAX_PICTURE_SHARE = 0.85
const PICTURE_PIXELS = 400
const WHITE = 250
const MIN_BLANK_ROWS = 2
const MAX_BLANK = 30
const RUNNING_TITLE_HEIGHT = 40
const HYPHEN_AT_END = /[-\u00ad\u2010]$/

const { OPS, Util } = PDFJS

function boundingBox(points: number[][]): Box {
  const xs = points.map(point => point[0])
  const ys = points.map(point => point[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

const apply = (m: Matrix, x: number, y: number) => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
]

const contains = (box: Box, x: number, y: number) =>
  x >= box.x &&
  x <= box.x + box.width &&
  y >= box.y &&
  y <= box.y + box.height

async function findPictures(page: PDFPageProxy): Promise<Box[]> {
  const viewport = page.getViewport({ scale: 1 })
  const { fnArray, argsArray } = await page.getOperatorList()
  const pictures: Box[] = []
  const saved: Matrix[] = []
  const forms: boolean[] = []
  let matrix: Matrix = viewport.transform
  let groupBox: number[] | null = null

  const addPicture = ([x0, y0, x1, y1]: number[]) => {
    const box = boundingBox(
      [
        [x0, y0],
        [x1, y0],
        [x0, y1],
        [x1, y1],
      ].map(([x, y]) => apply(matrix, x, y))
    )
    const isPicture =
      box.width >= MIN_PICTURE_SIZE &&
      box.height >= MIN_PICTURE_SIZE &&
      box.width * box.height <
        MAX_PICTURE_SHARE * viewport.width * viewport.height
    if (isPicture) pictures.push(box)
    return isPicture
  }

  fnArray.forEach((fn, index) => {
    const args = argsArray[index]
    switch (fn) {
      case OPS.beginGroup:
        saved.push(matrix)
        groupBox = args[0].bbox
        break
      case OPS.save:
        saved.push(matrix)
        break
      case OPS.restore:
      case OPS.endGroup:
        matrix = saved.pop() ?? matrix
        break
      case OPS.transform:
        matrix = Util.transform(matrix, args)
        break
      case OPS.paintFormXObjectBegin: {
        saved.push(matrix)
        if (args[0]) matrix = Util.transform(matrix, args[0])
        const bbox = args[1] ?? groupBox
        groupBox = null
        forms.push(!forms.includes(true) && bbox != null && addPicture(bbox))
        break
      }
      case OPS.paintFormXObjectEnd:
        matrix = saved.pop() ?? matrix
        forms.pop()
        break
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        if (!forms.includes(true)) addPicture([0, 0, 1, 1])
        break
    }
  })
  return pictures
}

async function renderPixels(
  page: PDFPageProxy,
  scale: number,
  { x, y, width, height }: Box
) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const canvasContext = canvas.getContext('2d', { willReadFrequently: true })!
  await page.render({
    canvasContext,
    viewport: page.getViewport({
      scale,
      offsetX: -x * scale,
      offsetY: -y * scale,
    }),
  }).promise
  const pixels = canvasContext.getImageData(0, 0, canvas.width, canvas.height)
  canvas.width = canvas.height = 0
  return pixels
}

async function findInnerLinks(page: PDFPageProxy): Promise<Box[]> {
  const { transform } = page.getViewport({ scale: 1 })
  const annotations = await page.getAnnotations()
  return annotations
    .filter(({ subtype, dest }) => subtype === 'Link' && dest)
    .map(({ rect: [x0, y0, x1, y1] }) =>
      boundingBox([apply(transform, x0, y0), apply(transform, x1, y1)])
    )
}

const measureContext = document.createElement('canvas').getContext('2d')!

function readWords(
  items: TextItem[],
  styles: Record<string, TextStyle>,
  transform: Matrix,
  pictures: Box[],
  links: Box[]
) {
  const words: PageToken[] = []
  let word: PageToken | null = null
  let lastSize = 0
  let lastBase = 0
  const closeWord = () => {
    if (word) words.push(word)
    word = null
  }

  for (const { str, transform: textMatrix, width, fontName, hasEOL } of items) {
    const m = Util.transform(transform, textMatrix)
    const size = Math.hypot(m[2], m[3]) || 1
    const length = Math.hypot(m[0], m[1]) || 1
    const along = [m[0] / length, m[1] / length]
    const up = [m[2] / size, m[3] / size]
    measureContext.font = `${size}px ${styles[fontName]?.fontFamily ?? 'serif'}`
    const measured = measureContext.measureText(str).width || 1
    const offset = (end: number) =>
      (measureContext.measureText(str.slice(0, end)).width / measured) * width

    const base = m[4] * up[0] + m[5] * up[1]
    if (
      HYPHEN_AT_END.test(word?.text ?? '')
        ? !/^\p{Ll}/u.test(str)
        : Math.abs(base - lastBase) > 0.1 * size ||
          Math.abs(size - lastSize) > 0.1 * size
    ) {
      closeWord()
    }
    lastBase = base
    lastSize = size
    let end = 0
    for (const found of str.matchAll(/\S+/g)) {
      if (found.index > end || (found.index > 0 && end === 0)) closeWord()
      end = found.index + found[0].length
      const from = offset(found.index)
      const to = offset(end)
      const box = boundingBox(
        [
          [from, 0.8 * size],
          [to, 0.8 * size],
          [from, -0.22 * size],
          [to, -0.22 * size],
        ].map(([a, b]) => [
          m[4] + along[0] * a + up[0] * b,
          m[5] + along[1] * a + up[1] * b,
        ])
      )
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      if (pictures.some(picture => contains(picture, x, y))) {
        closeWord()
        continue
      }
      word ??= { text: '', boxes: [], size: Math.round(size * 2) / 2 }
      word.text += found[0]
      word.boxes.push(box)
      word.link ||= links.some(link => contains(link, x, y))
    }
    if (end < str.length) closeWord()
    if (hasEOL && !HYPHEN_AT_END.test(word?.text ?? '')) closeWord()
  }
  closeWord()
  return words
}

const isSameLine = (a: PageToken, b?: PageToken) =>
  b != null &&
  Math.abs(a.boxes[0].y - b.boxes[0].y) < b.boxes[0].height / 2

async function addPictures(
  page: PDFPageProxy,
  words: PageToken[],
  pictures: Box[]
) {
  for (const box of pictures) {
    let next = words.findIndex(({ boxes: [other] }) => {
      const middle = other.y + other.height / 2
      return (
        middle > box.y + box.height &&
        other.x < box.x + box.width &&
        other.x + other.width > box.x
      )
    })
    if (next < 0) next = words.length
    while (next > 0 && isSameLine(words[next - 1], words[next])) next--
    words.splice(next, 0, {
      text: '',
      boxes: [box],
      picture: await renderPixels(
        page,
        Math.min(1.5, PICTURE_PIXELS / box.width),
        box
      ),
    })
  }
}

function findBands(
  { data, width, height }: ImageData,
  pictures: Box[],
  page: number
) {
  const rows = new Uint8Array(height)
  let left = width
  let right = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x)
      if (data[i] < WHITE || data[i + 1] < WHITE || data[i + 2] < WHITE) {
        rows[y] = 1
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
      }
    }
  }
  for (const box of pictures) {
    rows.fill(1, Math.max(0, Math.floor(box.y)), Math.ceil(box.y + box.height))
  }

  const bands: Band[] = []
  for (let y = 0; y < height; y++) {
    if (!rows[y]) continue
    const last = bands[bands.length - 1]
    if (last && y - last.bottom < MIN_BLANK_ROWS) last.bottom = y + 1
    else bands.push({ page, top: y, bottom: y + 1 })
  }
  return { bands, left, right }
}

function widenBands(bands: Band[]) {
  return bands.map(({ page, top, bottom }, index) => {
    const before = bands[index - 1]
    const after = bands[index + 1]
    const space = (blank: number) => Math.min(blank, MAX_BLANK) / 2
    return {
      page,
      top: top - (before?.page === page ? space(top - before.bottom) : 3),
      bottom:
        bottom + (after?.page === page ? space(after.top - bottom) : 3),
    }
  })
}

const shiftBands = (token: Token, by: number): Token => ({
  ...token,
  boxes: token.boxes.map(box => ({ ...box, band: box.band + by })),
})

type PageContent = { tokens: Token[]; bands: Band[] }

function dropRunningTitles(pages: PageContent[]) {
  const keyOf = ({ tokens, bands }: PageContent, index: number) => {
    const band = bands[index]
    const inBand = tokens.filter(({ boxes }) => boxes[0].band === index)
    if (
      !band ||
      band.bottom - band.top > RUNNING_TITLE_HEIGHT ||
      inBand.some(token => token.picture)
    ) {
      return null
    }
    const text = inBand
      .map(token => token.text)
      .join(' ')
      .replace(/\d+/g, '#')
    const top = inBand[0]?.boxes[0].y ?? band.top
    return `${text}|${Math.round(top)}`
  }

  for (const atEnd of [false, true]) {
    while (true) {
      const keys = pages.map(page =>
        keyOf(page, atEnd ? page.bands.length - 1 : 0)
      )
      const counts = new Map<string, number>()
      for (const key of keys) {
        if (key != null) counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      const isRunningTitle = (key: string | null) =>
        key != null &&
        counts.get(key)! >= (key.startsWith('|') ? pages.length / 2 : 2)
      if (!keys.some(isRunningTitle) || pages.length < 2) break
      pages.forEach((page, index) => {
        if (!isRunningTitle(keys[index])) return
        const dropped = atEnd ? page.bands.length - 1 : 0
        page.bands.splice(dropped, 1)
        page.tokens = page.tokens
          .filter(({ boxes }) => boxes[0].band !== dropped)
          .map(token => (atEnd ? token : shiftBands(token, -1)))
      })
    }
  }
}

export async function readPdf(
  doc: PDFDocumentProxy,
  signal: AbortSignal
): Promise<PdfContent> {
  const pages: PDFPageProxy[] = []
  const contents: PageContent[] = []
  let left = Infinity
  let right = 0

  for (let number = 1; number <= doc.numPages; number++) {
    signal.throwIfAborted()
    const page = await doc.getPage(number)
    pages.push(page)
    const viewport = page.getViewport({ scale: 1 })
    const pictures = await findPictures(page)
    const { items, styles } = await page.getTextContent()
    const words = readWords(
      items.filter((item): item is TextItem => 'str' in item),
      styles,
      viewport.transform,
      pictures,
      await findInnerLinks(page)
    )
    await addPictures(page, words, pictures)
    const pixels = await renderPixels(page, 1, {
      x: 0,
      y: 0,
      width: viewport.width,
      height: viewport.height,
    })
    page.cleanup()
    const found = findBands(pixels, pictures, number - 1)
    left = Math.min(left, found.left)
    right = Math.max(right, found.right)
    contents.push({
      bands: found.bands,
      tokens: words.map(token => ({
        ...token,
        boxes: token.boxes.map(box => {
          const middle = box.y + box.height / 2
          const band = found.bands.findIndex(({ bottom }) => bottom > middle)
          return { ...box, band: band < 0 ? found.bands.length - 1 : band }
        }),
      })),
    })
  }

  dropRunningTitles(contents)

  const bands: Band[] = []
  const tokens: Token[] = []
  for (const content of contents) {
    const pageTokens = content.tokens.map(token =>
      shiftBands(token, bands.length)
    )
    const last = tokens[tokens.length - 1]
    if (
      HYPHEN_AT_END.test(last?.text ?? '') &&
      /^\p{Ll}/u.test(pageTokens[0]?.text ?? '')
    ) {
      const rest = pageTokens.shift()!
      last.text += rest.text
      last.boxes.push(...rest.boxes)
    }
    tokens.push(...pageTokens)
    bands.push(...content.bands)
  }
  return { doc, pages, bands: widenBands(bands), tokens, left, right }
}
