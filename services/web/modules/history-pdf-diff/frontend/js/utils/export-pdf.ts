import {
  BlendMode,
  clip,
  endPath,
  PDFDocument,
  PDFName,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  StandardFonts,
} from 'pdf-lib'
import type { PdfComparison, Side, Strip } from './compare-pdfs'
import { findBreaks } from './find-breaks'

export type Title = { name: string; details: string }

const MARGIN = 30
const GAP = 20
const TITLE_HEIGHT = 34
const TITLE_SCALE = 4
const COLORS = {
  before: rgb(0.85, 0.23, 0.23),
  after: rgb(0.18, 0.62, 0.27),
}

async function embedPages(output: PDFDocument, { doc, pages }: Strip) {
  const source = await PDFDocument.load(await doc!.getData(), {
    updateMetadata: false,
  })
  const sourcePages = source.getPages()
  sourcePages.forEach(page => page.node.delete(PDFName.of('Annots')))
  return await output.embedPages(
    sourcePages,
    pages.map(({ view: [left, bottom, right, top] }) => ({
      left,
      bottom,
      right,
      top,
    })),
    pages.map(page => {
      const { transform, height } = page.getViewport({ scale: 1 })
      const [a, b, c, d, e, f] = transform
      return [a, -b, c, -d, e, height - f]
    })
  )
}

async function drawTitle({ name, details }: Title, width: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width * TITLE_SCALE
  canvas.height = TITLE_HEIGHT * TITLE_SCALE
  const context = canvas.getContext('2d')!
  context.scale(TITLE_SCALE, TITLE_SCALE)
  context.font = 'bold 10px sans-serif'
  context.fillText(name, 0, 10)
  context.font = '9px sans-serif'
  let shown = details
  while (shown && context.measureText(shown).width > width) {
    shown = `${shown.slice(0, -2)}…`
  }
  context.fillText(shown, 0, 22)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
  return await blob!.arrayBuffer()
}

export async function exportPdf(
  comparison: PdfComparison,
  titles: Record<Side, Title>
) {
  const { left, width, height, hasOldPaper } = comparison
  const output = await PDFDocument.create()
  const font = await output.embedFont(StandardFonts.Helvetica)

  const columns = []
  for (const side of hasOldPaper
    ? (['before', 'after'] as const)
    : (['after'] as const)) {
    const strip = comparison[side]
    columns.push({
      strip,
      color: COLORS[side],
      x: MARGIN + columns.length * (width + GAP),
      pages: await embedPages(output, strip),
      title: await output.embedPng(await drawTitle(titles[side], width)),
    })
  }

  const rows = columns.map(({ strip }) => strip.rows)
  const pageWidth = 2 * MARGIN + columns.length * (width + GAP) - GAP
  const contentHeight = Math.max(
    pageWidth * (hasOldPaper ? Math.SQRT1_2 : Math.SQRT2) -
      TITLE_HEIGHT -
      2 * MARGIN,
    ...rows.flat().map(({ top, bottom }) => bottom - top)
  )
  const breaks = findBreaks(rows, height, contentHeight)
  const contentTop = contentHeight + MARGIN

  for (let index = 1; index < breaks.length; index++) {
    const pageTop = Math.min(...breaks[index - 1])
    const page = output.addPage([
      pageWidth,
      contentTop + TITLE_HEIGHT + MARGIN,
    ])
    const toY = (y: number) => contentTop - (y - pageTop)

    columns.forEach(({ strip, color, x, pages, title }, column) => {
      const start = breaks[index - 1][column]
      const end = breaks[index][column]
      page.drawImage(title, {
        x,
        y: contentTop,
        width,
        height: TITLE_HEIGHT,
      })
      for (const chunk of strip.chunks) {
        const top = Math.max(chunk.y, start)
        const bottom = Math.min(chunk.y + chunk.height, end)
        if (top >= bottom) continue
        const source = pages[chunk.page]
        const pageHeight = strip.pages[chunk.page].getViewport({
          scale: 1,
        }).height
        page.pushOperators(
          pushGraphicsState(),
          rectangle(x, toY(bottom), width, bottom - top),
          clip(),
          endPath()
        )
        page.drawPage(source, {
          x: x - left,
          y: toY(chunk.y - chunk.top + pageHeight),
        })
        page.pushOperators(popGraphicsState())
      }
      for (const mark of strip.marks) {
        const middle = mark.y + mark.height / 2
        if (middle < start || middle >= end) continue
        const box = {
          x: x + mark.x - left,
          y: toY(mark.y + mark.height),
          width: mark.width,
          height: mark.height,
        }
        if (mark.kind === 'picture') {
          page.drawRectangle({ ...box, borderColor: color, borderWidth: 2 })
        } else if (mark.kind === 'number') {
          page.drawRectangle({ ...box, height: 1, color })
        } else {
          page.drawRectangle({
            ...box,
            color,
            opacity: 0.35,
            blendMode: BlendMode.Multiply,
          })
        }
      }
    })
    const number = `${index} / ${breaks.length - 1}`
    page.drawText(number, {
      x: (pageWidth - font.widthOfTextAtSize(number, 9)) / 2,
      y: MARGIN / 2,
      size: 9,
      font,
    })
  }
  return new Blob([(await output.save()) as BlobPart], {
    type: 'application/pdf',
  })
}
