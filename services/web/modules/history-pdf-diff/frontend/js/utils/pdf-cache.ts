import type { Side, Versions } from './compare-pdfs'
import type { PdfContent } from './read-pdf'

export type ReadPdf = { content: PdfContent; close: () => void }

const MAX_PDFS = 3

const toKey = ({ fromV, toV, only }: Versions, side: Side) => {
  if (side === 'after') return `${toV}`
  return only ? `${toV} without ${only}` : `${fromV}`
}

export class PdfCache {
  private pdfs = new Map<string, ReadPdf>()

  get(versions: Versions, side: Side) {
    const key = toKey(versions, side)
    const pdf = this.pdfs.get(key)
    if (!pdf) return undefined
    this.pdfs.delete(key)
    this.pdfs.set(key, pdf)
    return pdf.content
  }

  hasBoth(versions: Versions) {
    return (
      this.pdfs.has(toKey(versions, 'before')) &&
      this.pdfs.has(toKey(versions, 'after'))
    )
  }

  add(versions: Versions, side: Side, pdf: ReadPdf) {
    const key = toKey(versions, side)
    this.pdfs.get(key)?.close()
    this.pdfs.set(key, pdf)
    const [oldest] = this.pdfs.keys()
    if (this.pdfs.size > MAX_PDFS) {
      this.pdfs.get(oldest)!.close()
      this.pdfs.delete(oldest)
    }
  }

  clear() {
    this.pdfs.forEach(pdf => pdf.close())
    this.pdfs.clear()
  }
}
