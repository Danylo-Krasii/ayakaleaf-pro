import { KeyboardEvent, useMemo, useState } from 'react'
import { groupBy } from 'lodash'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import {
  OLDropdown,
  OLDropdownItem,
  OLDropdownMenu,
  OLDropdownToggle,
} from '@/shared/components/ol/ol-dropdown-menu'
import { useHistoryContext } from '../../context/history-context'
import { listParents } from '../../utils/paper-folder'

const FIXED_POSITION = { strategy: 'fixed' as const }

export default function FolderPicker() {
  const { t } = useTranslation()
  const { folders, folder: chosen, setFolder } = useHistoryContext()
  const [isOpen, setIsOpen] = useState(false)
  const [expanded, setExpanded] = useState<string[]>([])
  const foldersIn = useMemo(
    () => groupBy(folders, path => listParents(path).at(-1) ?? ''),
    [folders]
  )

  const handleToggle = (open: boolean) => {
    if (open) setExpanded(listParents(chosen ?? ''))
    setIsOpen(open)
  }

  const choose = (path: string | null) => {
    setIsOpen(false)
    if (path !== chosen) setFolder(path)
  }

  const setIsExpanded = (path: string, isExpanded: boolean) =>
    setExpanded(paths => {
      const others = paths.filter(other => other !== path)
      return isExpanded ? [...others, path] : others
    })

  const handleKeyDown = (event: KeyboardEvent, path: string) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      event.stopPropagation()
      setIsExpanded(path, event.key === 'ArrowRight')
    }
  }

  const renderFolders = (parent: string) =>
    foldersIn[parent]?.map(path => {
      const isExpanded = expanded.includes(path)
      const name = path.slice(path.lastIndexOf('/') + 1)
      return (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <li
          key={path}
          role="none"
          onKeyDown={event => handleKeyDown(event, path)}
        >
          <div className="history-folder-row">
            {foldersIn[path] ? (
              <button
                type="button"
                className="history-folder-expand"
                tabIndex={-1}
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? t('collapse') : t('expand')} ${path}`}
                onClick={() => setIsExpanded(path, !isExpanded)}
              >
                <MaterialIcon
                  type={isExpanded ? 'expand_more' : 'chevron_right'}
                />
              </button>
            ) : (
              <span className="history-folder-expand" />
            )}
            <OLDropdownItem
              as="button"
              role="menuitemradio"
              aria-checked={path === chosen}
              active={path === chosen}
              onClick={() => choose(path)}
              translate="no"
            >
              {name}
            </OLDropdownItem>
          </div>
          {isExpanded && foldersIn[path] && (
            <ul role="none">{renderFolders(path)}</ul>
          )}
        </li>
      )
    })

  const views = [
    { value: null, label: t('files_of_the_paper') },
    { value: '', label: t('all_project_files') },
  ]

  return (
    <div className="history-folder-picker">
      <span id="history-folder-label">{t('show_changes_in')}</span>
      <OLDropdown show={isOpen} onToggle={handleToggle} autoClose="outside">
        <OLDropdownToggle
          id="history-folder"
          variant="secondary"
          size="sm"
          aria-labelledby="history-folder-label history-folder"
        >
          <span translate={chosen ? 'no' : undefined}>
            {chosen || views.find(({ value }) => value === chosen)!.label}
          </span>
        </OLDropdownToggle>
        <OLDropdownMenu
          className="history-folder-menu"
          popperConfig={FIXED_POSITION}
          renderOnMount
        >
          {views.map(({ value, label }) => (
            <li role="none" key={label}>
              <OLDropdownItem
                as="button"
                role="menuitemradio"
                aria-checked={chosen === value}
                active={chosen === value}
                onClick={() => choose(value)}
              >
                {label}
              </OLDropdownItem>
            </li>
          ))}
          {renderFolders('')}
        </OLDropdownMenu>
      </OLDropdown>
    </div>
  )
}
