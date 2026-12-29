import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import OLButton from '@/shared/components/ol/ol-button'
import { useHistoryContext } from '../../context/history-context'
import { setCompared } from '../../utils/compared'
import { updateRangeForUpdate } from '../../utils/history-details'
import { updatesInFolders } from '../../utils/paper-folder'

export default function CompareVersions() {
  const { t } = useTranslation()
  const { selection, setSelection, resetSelection, updatesInfo, shownFolders } =
    useHistoryContext()
  const { compared } = selection

  const handleClick = () => {
    if (compared) {
      resetSelection()
      return
    }
    const [newest] = updatesInFolders(updatesInfo.updates, shownFolders)
    setSelection(selection =>
      setCompared(selection, newest ? [updateRangeForUpdate(newest)] : [])
    )
  }

  return (
    <div className="history-compare-versions">
      <OLButton
        size="sm"
        variant={compared ? 'primary' : 'secondary'}
        leadingIcon={<MaterialIcon type={compared ? 'close' : 'compare_arrows'} />}
        disabled={updatesInfo.updates.length === 0}
        onClick={handleClick}
      >
        {compared ? t('stop_comparing') : t('compare_versions')}
      </OLButton>
      {compared && compared.length < 2 && (
        <div role="status">
          {compared.length === 1
            ? t('select_one_more_version')
            : t('select_two_versions')}
        </div>
      )}
    </div>
  )
}
