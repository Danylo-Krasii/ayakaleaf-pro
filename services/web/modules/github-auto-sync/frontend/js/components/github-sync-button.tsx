import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getJSON, postJSON } from '@/infrastructure/fetch-json'
import { useIdeReactContext } from '@/features/ide-react/context/ide-react-context'
import { useProjectContext } from '@/shared/context/project-context'
import MaterialIcon from '@/shared/components/material-icon'
import OLBadge from '@/shared/components/ol/ol-badge'
import OLButton from '@/shared/components/ol/ol-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import { debugConsole } from '@/utils/debugging'
import useInstanceFeatures from '@modules/instance-features/frontend/js/use-instance-features'

const REFRESH_MS = 30_000

type SyncState = {
  linked: boolean
  failed?: boolean
  status: 'clean' | 'conflict' | 'diverged'
  commits: number
  edited: boolean
  branchUrl?: string | null
}

type Mode =
  | 'syncing'
  | 'error'
  | 'conflict'
  | 'diverged'
  | 'news'
  | 'edited'
  | 'synced'

function getMode(state: SyncState, isSyncing: boolean, isError: boolean): Mode {
  if (isSyncing) return 'syncing'
  if (isError || state.failed) return 'error'
  if (state.status !== 'clean') return state.status
  if (state.commits > 0) return 'news'
  return state.edited ? 'edited' : 'synced'
}

export default function GitHubSyncButton() {
  const { githubSync } = useInstanceFeatures()
  const { permissionsLevel } = useIdeReactContext()
  const canWrite =
    permissionsLevel === 'owner' || permissionsLevel === 'readAndWrite'
  return githubSync && canWrite ? <SyncButton /> : null
}

function SyncButton() {
  const { t } = useTranslation()
  const { projectId } = useProjectContext()
  const url = `/project/${projectId}/github-auto-sync`
  const [state, setState] = useState<SyncState>()
  const [isSyncing, setIsSyncing] = useState(false)
  const [isError, setIsError] = useState(false)

  useEffect(() => {
    if (isSyncing) return
    let isCurrent = true
    const refresh = () => {
      if (document.hidden) return
      getJSON<SyncState>(url)
        .then(newState => {
          if (!isCurrent) return
          setState(newState)
          setIsError(false)
        })
        .catch(err => {
          debugConsole.error(err)
          if (isCurrent) setIsError(true)
        })
    }
    refresh()
    const timer = window.setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      isCurrent = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [url, isSyncing])

  const handleClick = useCallback(async () => {
    setIsSyncing(true)
    try {
      const newState = await postJSON<SyncState>(url)
      setState(newState)
      setIsError(false)
      if (newState.status === 'conflict' && newState.branchUrl) {
        window.open(newState.branchUrl, '_blank', 'noopener')
      }
    } catch (err) {
      debugConsole.error(err)
      setIsError(true)
    } finally {
      setIsSyncing(false)
    }
  }, [url])

  if (!state?.linked) return null

  const mode = getMode(state, isSyncing, isError)
  const descriptions: Record<Mode, string> = {
    syncing: t('importing_and_merging_changes_in_github'),
    error: t('github_sync_error'),
    conflict: t('github_conflict_open_branch'),
    diverged: t('github_repository_diverged'),
    news: t('pull_github_changes_into_sharelatex'),
    edited: t('push_sharelatex_changes_to_github'),
    synced: t('no_new_commits_in_github'),
  }
  const isProblem = mode === 'error' || mode === 'conflict' || mode === 'diverged'
  const isPending = mode === 'news' || mode === 'edited'

  return (
    <div className="ide-redesign-toolbar-button-container">
      <OLTooltip
        id="tooltip-github-sync"
        description={descriptions[mode]}
        overlayProps={{ delay: 0, placement: 'bottom' }}
      >
        <OLButton
          size="sm"
          variant={isProblem ? 'danger' : isPending ? 'primary' : 'secondary'}
          leadingIcon={
            <MaterialIcon
              type={isProblem ? 'error' : mode === 'synced' ? 'check' : 'sync'}
            />
          }
          onClick={handleClick}
          disabled={isSyncing}
          data-github-sync={mode}
        >
          {isSyncing
            ? t('syncing')
            : isPending
              ? t('sync_with_github')
              : t('github')}
          {mode === 'news' && (
            <OLBadge pill bg="warning" className="lh-1">
              {state.commits}
            </OLBadge>
          )}
        </OLButton>
      </OLTooltip>
    </div>
  )
}
