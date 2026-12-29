import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import Toolbar from './toolbar/toolbar'
import Main from './main'
import LoadingSpinner from '../../../../shared/components/loading-spinner'
import Notification from '@/shared/components/notification'
import OLButton from '@/shared/components/ol/ol-button'
import { Diff, DocDiffResponse } from '../../services/types/doc'
import { FileChanged, FileDiff } from '../../services/types/file'
import { useHistoryContext } from '../../context/history-context'
import { diffDoc } from '../../services/api'
import { highlightsFromDiffResponse } from '../../utils/highlights-from-diff-response'
import { isFileChanged } from '../../utils/file-diff'
import { joinDiffs } from '../../utils/join-diffs'
import { onlyTickedParam } from '../../utils/ticked'
import { useErrorBoundary } from 'react-error-boundary'
import useAsync from '../../../../shared/hooks/use-async'
import { useTranslation } from 'react-i18next'

const PdfDiffView = lazy(
  () =>
    import('@modules/history-pdf-diff/frontend/js/components/pdf-diff-view')
)

type FileDocDiff = { file: FileDiff; diff: DocDiffResponse['diff'] }

function DiffView() {
  const { selection, projectId, loadingFileDiffs, updatesInfo, diffMode } =
    useHistoryContext()
  const { isLoading, data, runAsync } = useAsync<FileDocDiff[]>()
  const { t } = useTranslation()
  const { updateRange, selectedFile, files, isPaperChanged } = selection
  const [forcedRange, setForcedRange] = useState<typeof updateRange>(null)
  const only = onlyTickedParam(selection)
  const { showBoundary } = useErrorBoundary()

  const isCurrentVersion =
    !!updateRange && updatesInfo.updates[0].toV === updateRange.toV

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
          !updateRange || !files.length ? (
            <LoadingSpinner />
          ) : !isPaperChanged && forcedRange !== updateRange ? (
            <div className="history-content">
              <div className="notification-list">
                <Notification
                  type="info"
                  content={t('no_file_of_the_paper_changed')}
                  action={
                    <OLButton
                      variant="secondary"
                      onClick={() => setForcedRange(updateRange)}
                    >
                      {t('compare_anyway')}
                    </OLButton>
                  }
                />
              </div>
            </div>
          ) : (
            <Suspense fallback={<LoadingSpinner />}>
              <PdfDiffView
                projectId={projectId}
                fromV={updateRange.fromV}
                toV={updateRange.toV}
                only={only}
              />
            </Suspense>
          )
        ) : (
          <Main diff={diff} isLoading={isLoading || loadingFileDiffs} />
        )}
      </div>
    </div>
  )
}

export default DiffView
