import { memo, useEffect, useRef } from 'react'
import type {
  PDFPageProxy,
  RenderTask,
} from 'pdfjs-dist/types/src/display/api'
import { captureException } from '@/infrastructure/error-reporter'
import { Side, Strip } from '../utils/compare-pdfs'
import { Chunk } from '../utils/place-bands'

type PdfChunkProps = {
  page: PDFPageProxy
  chunk: Chunk
  left: number
  width: number
  scale: number
}

function PdfChunk({ page, chunk, left, width, scale }: PdfChunkProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const pixelScale = scale * (window.devicePixelRatio || 1)
    let task: RenderTask | undefined
    const observer = new IntersectionObserver(
      entries => {
        task?.cancel()
        task = undefined
        if (!entries[entries.length - 1].isIntersecting) {
          canvas.width = canvas.height = 0
          page.cleanup()
          return
        }
        canvas.width = Math.ceil(width * pixelScale)
        canvas.height = Math.ceil(chunk.height * pixelScale)
        task = page.render({
          canvasContext: canvas.getContext('2d')!,
          viewport: page.getViewport({
            scale: pixelScale,
            offsetX: -left * pixelScale,
            offsetY: -chunk.top * pixelScale,
          }),
        })
        task.promise.catch(error => {
          if (error.name !== 'RenderingCancelledException') {
            captureException(error)
          }
        })
      },
      { root: canvas.closest('.history-pdf-diff-scroller'), rootMargin: '800px' }
    )
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      task?.cancel()
    }
  }, [page, chunk, left, width, scale])

  return (
    <canvas
      ref={canvasRef}
      style={{
        top: chunk.y * scale,
        width: width * scale,
        height: chunk.height * scale,
      }}
    />
  )
}

type PdfStripProps = {
  side: Side
  strip: Strip
  left: number
  width: number
  height: number
  scale: number
}

function PdfStrip({ side, strip, left, width, height, scale }: PdfStripProps) {
  return (
    <div
      className={`history-pdf-diff-strip history-pdf-diff-${side}`}
      style={{ width: width * scale, height: height * scale }}
    >
      {strip.chunks.map(chunk => (
        <PdfChunk
          key={`${chunk.page}-${chunk.top}`}
          page={strip.pages[chunk.page]}
          chunk={chunk}
          left={left}
          width={width}
          scale={scale}
        />
      ))}
      {strip.marks.map((mark, index) => (
        <div
          key={index}
          className={`history-pdf-diff-${mark.kind}`}
          style={{
            left: (mark.x - left) * scale,
            top: mark.y * scale,
            width: mark.width * scale,
            height: mark.height * scale,
          }}
        />
      ))}
    </div>
  )
}

export default memo(PdfStrip)
