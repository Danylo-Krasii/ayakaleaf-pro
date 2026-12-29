import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { captureException } from '@/infrastructure/error-reporter'
import LoadingSpinner from '@/shared/components/loading-spinner'
import Notification from '@/shared/components/notification'
import OLButton from '@/shared/components/ol/ol-button'
import {
  comparePdfs,
  NoPdfError,
  PdfComparison,
  Side,
  Versions,
} from '../utils/compare-pdfs'
import type { Title } from '../utils/export-pdf'
import type { PdfCache } from '../utils/pdf-cache'
import PdfStrip from './pdf-strip'

const COLUMN_PADDING = 8
const CHANGE_GAP = 30
const CHANGE_OFFSET = 80

type State = {
  step: 'compiling' | 'comparing' | 'done'
  comparison?: PdfComparison
  error?: unknown
}

type PdfDiffViewProps = Versions & {
  cache: PdfCache
  titles: Record<Side, Title>
  fileName: string
}

export default function PdfDiffView({
  projectId,
  fromV,
  toV,
  only,
  cache,
  titles,
  fileName,
}: PdfDiffViewProps) {
  const { t } = useTranslation()
  const [{ step, comparison, error }, setState] = useState<State>({
    step: 'compiling',
  })
  const [attempt, setAttempt] = useState(0)
  const [columnWidth, setColumnWidth] = useState(0)
  const [download, setDownload] = useState<'idle' | 'running' | 'failed'>(
    'idle'
  )
  const scrollerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const abortController = new AbortController()
    const { signal } = abortController
    setState({ step: 'compiling' })
    comparePdfs({ projectId, fromV, toV, only }, cache, signal, () =>
      setState({ step: 'comparing' })
    )
      .then(comparison => {
        if (!signal.aborted) setState({ step: 'done', comparison })
      })
      .catch(error => {
        if (signal.aborted) return
        if (!(error instanceof NoPdfError)) captureException(error)
        setState({ step: 'done', error })
      })
    return () => abortController.abort()
  }, [projectId, fromV, toV, only, cache, attempt])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const observer = new ResizeObserver(() =>
      setColumnWidth(Math.floor(scroller.clientWidth / 2) - 2 * COLUMN_PADDING)
    )
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [comparison])

  const changes = useMemo(() => {
    const starts: number[] = []
    let end = -Infinity
    const marks = comparison
      ? [...comparison.before.marks, ...comparison.after.marks]
      : []
    for (const { y, height } of marks
      .filter(mark => mark.kind !== 'number')
      .sort((a, b) => a.y - b.y)) {
      if (y > end + CHANGE_GAP) starts.push(y)
      end = Math.max(end, y + height)
    }
    return starts
  }, [comparison])

  if (error) {
    const noPdf = error instanceof NoPdfError
    return (
      <div className="history-content">
        <div className="notification-list">
          <Notification
            type="error"
            content={
              !noPdf
                ? t('something_went_wrong_server')
                : error.side === 'before'
                  ? t('old_version_could_not_be_compiled')
                  : t('new_version_could_not_be_compiled')
            }
            action={
              <OLButton
                variant="secondary"
                onClick={() => setAttempt(attempt + 1)}
              >
                {t('reconnect')}
              </OLButton>
            }
          />
        </div>
      </div>
    )
  }

  if (!comparison) {
    return (
      <LoadingSpinner
        loadingText={
          step === 'compiling'
            ? t('compiling_both_versions')
            : t('comparing_pages')
        }
      />
    )
  }

  const sides = comparison.hasOldPaper
    ? (['before', 'after'] as const)
    : (['after'] as const)
  const scale = columnWidth / comparison.width
  const goToChange = (direction: 1 | -1) => {
    const scroller = scrollerRef.current!
    const tops = changes.map(y => Math.max(0, y * scale - CHANGE_OFFSET))
    const top =
      direction > 0
        ? tops.find(top => top > scroller.scrollTop + 1)
        : tops.findLast(top => top < scroller.scrollTop - 1)
    if (top != null) scroller.scrollTo({ top })
  }

  const handleDownload = async () => {
    setDownload('running')
    try {
      const { exportPdf } = await import('../utils/export-pdf')
      const url = URL.createObjectURL(await exportPdf(comparison, titles))
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setDownload('idle')
    } catch (error) {
      captureException(error as Error)
      setDownload('failed')
    }
  }

  return (
    <div className="history-pdf-diff">
      <div className="history-pdf-diff-header">
        {comparison.hasOldPaper ? (
          <span title={t('underlined_numbers_only_renumbered')}>
            {t('n_changed_places', { count: changes.length })}{' '}
            <OLButton
              size="sm"
              variant="secondary"
              disabled={!changes.length}
              onClick={() => goToChange(-1)}
            >
              {t('previous_change')}
            </OLButton>{' '}
            <OLButton
              size="sm"
              variant="secondary"
              disabled={!changes.length}
              onClick={() => goToChange(1)}
            >
              {t('next_change')}
            </OLButton>
          </span>
        ) : (
          <span>{t('old_version_has_no_paper')}</span>
        )}
        {download === 'failed' && (
          <span role="alert">{t('something_went_wrong_server')}</span>
        )}
        <OLButton
          size="sm"
          variant="secondary"
          isLoading={download === 'running'}
          loadingLabel={t('download_pdf')}
          onClick={handleDownload}
        >
          {t('download_pdf')}
        </OLButton>
      </div>
      <div className="history-pdf-diff-scroller" ref={scrollerRef}>
        {columnWidth > 0 &&
          sides.map(side => (
            <PdfStrip
              key={side}
              side={side}
              strip={comparison[side]}
              left={comparison.left}
              width={comparison.width}
              height={comparison.height}
              scale={scale}
            />
          ))}
      </div>
    </div>
  )
}
