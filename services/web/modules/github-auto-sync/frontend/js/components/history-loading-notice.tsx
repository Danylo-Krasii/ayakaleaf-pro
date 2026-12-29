import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getJSON } from '@/infrastructure/fetch-json'
import { useIdeReactContext } from '@/features/ide-react/context/ide-react-context'
import { useProjectContext } from '@/shared/context/project-context'
import LoadingSpinner from '@/shared/components/loading-spinner'
import { debugConsole } from '@/utils/debugging'
import useInstanceFeatures from '@modules/instance-features/frontend/js/use-instance-features'

const REFRESH_MS = 10_000

export default function HistoryLoadingNotice({
  onLoaded,
}: {
  onLoaded: () => void
}) {
  const { t } = useTranslation()
  const { githubSync } = useInstanceFeatures()
  const { permissionsLevel } = useIdeReactContext()
  const { projectId } = useProjectContext()
  const [isLoading, setIsLoading] = useState(false)
  const onLoadedRef = useRef(onLoaded)
  onLoadedRef.current = onLoaded
  const canAsk =
    githubSync &&
    (permissionsLevel === 'owner' || permissionsLevel === 'readAndWrite')

  useEffect(() => {
    if (!canAsk) return
    let timer: number
    let isCurrent = true
    const refresh = async (wasLoading: boolean) => {
      let isStillLoading = wasLoading
      try {
        const state = await getJSON<{ isLoadingHistory: boolean }>(
          `/project/${projectId}/github-auto-sync`
        )
        isStillLoading = state.isLoadingHistory
      } catch (err) {
        debugConsole.error(err)
      }
      if (!isCurrent) return
      setIsLoading(isStillLoading)
      if (isStillLoading) {
        timer = window.setTimeout(() => refresh(true), REFRESH_MS)
      } else if (wasLoading) {
        onLoadedRef.current()
      }
    }
    refresh(false)
    return () => {
      isCurrent = false
      window.clearTimeout(timer)
    }
  }, [canAsk, projectId])

  if (!isLoading) return null

  return (
    <div className="history-loading-notice">
      <LoadingSpinner
        size="sm"
        loadingText={t('earlier_commits_are_loading')}
      />
    </div>
  )
}
