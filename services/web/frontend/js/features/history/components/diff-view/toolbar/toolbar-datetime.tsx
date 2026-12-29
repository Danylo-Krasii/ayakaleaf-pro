import { Trans, useTranslation } from 'react-i18next'
import { formatTime } from '../../../../utils/format-date'
import type { HistoryContextValue } from '../../../context/types/history-context-value'

type ToolbarDatetimeProps = {
  selection: HistoryContextValue['selection']
}

export default function ToolbarDatetime({ selection }: ToolbarDatetimeProps) {
  const { t } = useTranslation()

  if (selection.ticked && selection.ticked.length > 1) {
    return (
      <div className="history-react-toolbar-datetime">
        {t('n_ticked_changes', { count: selection.ticked.length })}
      </div>
    )
  }

  return (
    <div className="history-react-toolbar-datetime">
      {selection.comparing ? (
        <Trans
          i18nKey="comparing_from_x_to_y"
          // eslint-disable-next-line react/jsx-key
          components={[<time className="history-react-toolbar-time" />]}
          values={{
            startTime: formatTime(
              selection.updateRange?.fromVTimestamp,
              'Do MMMM · h:mm a'
            ),
            endTime: formatTime(
              selection.updateRange?.toVTimestamp,
              'Do MMMM · h:mm a'
            ),
          }}
          shouldUnescape
          tOptions={{ interpolation: { escapeValue: true } }}
        />
      ) : (
        <Trans
          i18nKey="viewing_x"
          // eslint-disable-next-line react/jsx-key
          components={[<time className="history-react-toolbar-time" />]}
          values={{
            endTime: formatTime(
              selection.updateRange?.toVTimestamp,
              'Do MMMM · h:mm a'
            ),
          }}
          shouldUnescape
          tOptions={{ interpolation: { escapeValue: true } }}
        />
      )}
    </div>
  )
}
