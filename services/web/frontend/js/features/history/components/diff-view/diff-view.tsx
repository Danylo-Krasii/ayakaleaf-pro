import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { maxBy } from 'lodash'
import Toolbar from './toolbar/toolbar'
import Main from './main'
import LoadingSpinner from '../../../../shared/components/loading-spinner'
import OLButton from '@/shared/components/ol/ol-button'
import { Diff, DocDiffResponse } from '../../services/types/doc'
import { FileChanged, FileDiff } from '../../services/types/file'
import { useHistoryContext } from '../../context/history-context'
import { diffDoc } from '../../services/api'
import { highlightsFromDiffResponse } from '../../utils/highlights-from-diff-response'
import { isFileChanged } from '../../utils/file-diff'
import { selectVersion } from '../../utils/compared'
import { joinDiffs } from '../../utils/join-diffs'
import { onlyTickedParam } from '../../utils/ticked'
import { useErrorBoundary } from 'react-error-boundary'
import useAsync from '../../../../shared/hooks/use-async'
import { useTranslation } from 'react-i18next'
import { useProjectContext } from '@/shared/context/project-context'
import { formatTime } from '../../../utils/format-date'
import {
  getUpdateForVersion,
  updateRangeForUpdate,
} from '../../utils/history-details'
import { PdfCache } from '@modules/history-pdf-diff/frontend/js/utils/pdf-cache'

const PdfDiffView = lazy(
  () =>
    import('@modules/history-pdf-diff/frontend/js/components/pdf-diff-view')
)

type FileDocDiff = { file: FileDiff; diff: DocDiffResponse['diff'] }

function DiffView() {
  const {
    selection,
    setSelection,
    projectId,
    loadingFileDiffs,
    updatesInfo,
    diffMode,
  } = useHistoryContext()
  const { isLoading, data, runAsync } = useAsync<FileDocDiff[]>()
  const { t } = useTranslation()
  const { updateRange, selectedFile, files, isPaperChanged } = selection
  const only = onlyTickedParam(selection)
  const { name: projectName } = useProjectContext()
  const [pdfCache] = useState(() => new PdfCache())
  const [startedPdfs, setStartedPdfs] = useState('')
  const hasUpdates = updatesInfo.updates.length > 0
  const { showBoundary } = useErrorBoundary()

  const isCurrentVersion =
    !!updateRange &&
    selection.clicked == null &&
    updatesInfo.updates[0].toV === updateRange.toV

  useEffect(() => {
    if (hasUpdates) return () => pdfCache.clear()
  }, [hasUpdates, pdfCache])

  const shownFiles = useMemo((): FileDiff[] => {
    if (diffMode === 'project') {
      return files
        .filter((file): file is FileChanged => isFileChanged(file))
        .sort((a, b) =>
          a.pathname.localeCompare(b.pathname, undefined, { numeric: true })
        )
    }
    return diffMode === 'file' && selectedFile?.pathname ? [selectedFile] : []
  }, [diffMode, files, selectedFile])

  useEffect(() => {
    if (!updateRange || loadingFileDiffs) {
      return
    }

    const { fromV, toV } = updateRange
    let abortController: AbortController | null = new AbortController()
    const { signal } = abortController

    runAsync(
      Promise.all(
        shownFiles.map(async file => {
          const { diff } = await diffDoc(
            projectId,
            fromV,
            toV,
            file.pathname,
            only,
            signal
          )
          return { file, diff }
        })
      )
    )
      .catch(showBoundary)
      .finally(() => {
        abortController = null
      })

    // Abort an existing request before starting a new one or on unmount
    return () => {
      if (abortController) {
        abortController.abort()
      }
    }
  }, [
    projectId,
    runAsync,
    updateRange,
    shownFiles,
    only,
    loadingFileDiffs,
    showBoundary,
  ])

  const diff = useMemo((): Diff | null => {
    if (!data?.length) {
      return null
    }

    if (diffMode === 'file') {
      const [{ diff }] = data
      return 'binary' in diff
        ? { binary: true }
        : { binary: false, docDiff: highlightsFromDiffResponse(diff, t) }
    }

    return {
      binary: false,
      docDiff: joinDiffs(
        data.map(({ file, diff }) => ({
          pathname: file.pathname,
          operation: isFileChanged(file) ? file.operation : undefined,
          ...('binary' in diff
            ? { doc: '', highlights: [] }
            : highlightsFromDiffResponse(diff, t)),
        }))
      ),
    }
  }, [data, diffMode, t])

  const describe = (version: number) => {
    const update = getUpdateForVersion(version, updatesInfo.updates)
    if (!update) return ''
    const { end_ts: time, origin } = update.meta
    const message = origin?.kind === 'git-commit' ? ` · ${origin.message}` : ''
    return formatTime(time, 'Do MMMM YYYY, h:mm a') + message
  }

  const renderPdfs = () => {
    if (!updateRange || !files.length) return <LoadingSpinner />

    const { fromV, toV } = updateRange
    const versions = { projectId, fromV, toV, only }
    const pdfs = [fromV, toV, only].join()
    const newest = updateRangeForUpdate(updatesInfo.updates[0])
    const compareWithNewest = () => {
      const viewed = maxBy(selection.ticked, 'toV') ?? updateRange
      setSelection(selection => selectVersion(selection, viewed, newest))
      setStartedPdfs([toV, newest.toV, undefined].join())
    }
    const titles = {
      before: {
        name: t('old_version'),
        details: only ? t('without_the_ticked_changes') : describe(fromV),
      },
      after: { name: t('new_version'), details: describe(toV) },
    }

    return (
      <div className="history-pdf-view">
        <div className="history-pdf-titles">
          {[titles.before, titles.after].map(({ name, details }) => (
            <div key={name} title={details}>
              <strong>{name}</strong> {details}
            </div>
          ))}
        </div>
        {startedPdfs === pdfs || pdfCache.hasBoth(versions) ? (
          <Suspense fallback={<LoadingSpinner />}>
            <PdfDiffView
              {...versions}
              cache={pdfCache}
              titles={titles}
              fileName={`${projectName} ${formatTime(updateRange.fromVTimestamp, 'YYYY-MM-DD')} - ${formatTime(updateRange.toVTimestamp, 'YYYY-MM-DD')}.pdf`}
            />
          </Suspense>
        ) : (
          <div className="history-pdf-start">
            {!isPaperChanged && <p>{t('no_file_of_the_paper_changed')}</p>}
            {!isPaperChanged && toV < newest.toV && (
              <OLButton onClick={compareWithNewest}>
                {t('compare_with_the_newest_paper')}
              </OLButton>
            )}{' '}
            <OLButton
              variant={isPaperChanged ? 'primary' : 'secondary'}
              onClick={() => setStartedPdfs(pdfs)}
            >
              {isPaperChanged ? t('compare_pdfs') : t('compare_anyway')}
            </OLButton>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="doc-panel">
      <div className="history-header toolbar-container">
        <Toolbar
          diff={diff}
          selection={selection}
          isCurrentVersion={isCurrentVersion}
        />
      </div>
      <div className="doc-container">
        {diffMode === 'pdf' ? (
          renderPdfs()
        ) : (
          <Main diff={diff} isLoading={isLoading || loadingFileDiffs} />
        )}
      </div>
    </div>
  )
}

export default DiffView
