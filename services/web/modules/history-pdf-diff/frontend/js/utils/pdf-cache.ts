import type { PdfContent } from './read-pdf'

export type ReadPdf = { content: PdfContent; close: () => void }

const MAX_PDFS = 3

export class PdfCache {
  private pdfs = new Map<number, ReadPdf>()

  has(version: number) {
    return this.pdfs.has(version)
  }

  get(version: number) {
    const pdf = this.pdfs.get(version)
    if (!pdf) return undefined
    this.pdfs.delete(version)
    this.pdfs.set(version, pdf)
    return pdf.content
  }

  add(version: number, pdf: ReadPdf) {
    this.pdfs.get(version)?.close()
    this.pdfs.set(version, pdf)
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
