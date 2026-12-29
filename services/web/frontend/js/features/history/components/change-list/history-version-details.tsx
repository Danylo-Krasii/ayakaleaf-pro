import classnames from 'classnames'
import { HistoryContextValue } from '../../context/types/history-context-value'
import { UpdateRange } from '../../services/types/update'
import { ReactNode, MouseEvent } from 'react'
import {
  ItemSelectionState,
  updateRangeForUpdate,
} from '../../utils/history-details'
import { selectVersion, toggleCompared } from '../../utils/compared'
import { useHistoryContext } from '../../context/history-context'

type HistoryVersionDetailsProps = {
  children: ReactNode
  updateRange: UpdateRange
  selectionState: ItemSelectionState
  selectable: boolean
  setSelection: HistoryContextValue['setSelection']
}

function HistoryVersionDetails({
  children,
  selectionState,
  updateRange,
  selectable,
  setSelection,
}: HistoryVersionDetailsProps) {
  const { updatesInfo } = useHistoryContext()

  const handleSelect = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (
      !target.closest('.dropdown, .history-version-tick, .history-version-changes-toggle') &&
      e.currentTarget.contains(target)
    ) {
      setSelection(selection =>
        selection.compared
          ? toggleCompared(selection, updateRange)
          : selectVersion(
              selection,
              updateRange,
              updateRangeForUpdate(updatesInfo.updates[0])
            )
      )
    }
  }

  return (
    // TODO: Sort out accessibility for this
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events,jsx-a11y/no-static-element-interactions
    <div
      className={classnames('history-version-details', {
        'history-version-selected':
          selectionState === 'upperSelected' ||
          selectionState === 'lowerSelected' ||
          selectionState === 'selected',
        'history-version-within-selected': selectionState === 'withinSelected',
        'history-version-selectable': selectable,
      })}
      data-testid="history-version-details"
      data-selected={selectionState}
      onClick={selectable ? handleSelect : undefined}
    >
      {children}
    </div>
  )
}

export default HistoryVersionDetails
