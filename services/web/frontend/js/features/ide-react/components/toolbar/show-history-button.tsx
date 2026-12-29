import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import OLButton from '@/shared/components/ol/ol-button'
import { useLayoutContext } from '@/shared/context/layout-context'
import { useCallback } from 'react'
import { useEditorAnalytics } from '@/shared/hooks/use-editor-analytics'
import useIsNetworkStalled from '@/features/ide-react/hooks/use-is-network-stalled'

export default function ShowHistoryButton() {
  const { t } = useTranslation()
  const { view, setView, restoreView } = useLayoutContext()
  const { sendEvent } = useEditorAnalytics()
  const isDisabledDueToNetworkStall = useIsNetworkStalled()

  const toggleHistoryOpen = useCallback(() => {
    const action = view === 'history' ? 'close' : 'open'
    sendEvent('navigation-clicked-history', { action })
    if (view === 'history') {
      restoreView()
    } else {
      setView('history')
    }
  }, [view, setView, sendEvent, restoreView])

  return (
    <div className="ide-redesign-toolbar-button-container">
      <OLButton
        size="sm"
        variant="secondary"
        leadingIcon={<MaterialIcon type="history" />}
        onClick={toggleHistoryOpen}
        disabled={isDisabledDueToNetworkStall}
      >
        {t('history')}
      </OLButton>
    </div>
  )
}
