import { useMemo } from 'react'
import { orderBy, reduce } from 'lodash'
import { useHistoryContext } from '../context/history-context'
import {
  fileTreeDiffToFileTreeData,
  reducePathsToTree,
} from '../utils/file-tree'
import HistoryFileTreeFolderList from './file-tree/history-file-tree-folder-list'
import OLFormSelect from '@/shared/components/ol/ol-form-select'
import { useTranslation } from 'react-i18next'

export default function HistoryFileTree() {
  const { t } = useTranslation()
  const { selection, folders, folder, setFolder } = useHistoryContext()

  const fileTree = useMemo(
    () => reduce(selection.files, reducePathsToTree, []),
    [selection.files]
  )

  const sortedFileTree = useMemo(
    () => orderBy(fileTree, ['-type', 'operation', 'name']),
    [fileTree]
  )

  const mappedFileTree = useMemo(
    () => fileTreeDiffToFileTreeData(sortedFileTree),
    [sortedFileTree]
  )

  return (
    <>
      {folders.length > 0 && (
        <div className="history-file-tree-scope">
          <label htmlFor="history-folder">{t('show_changes_in')}</label>
          <OLFormSelect
            id="history-folder"
            size="sm"
            value={folder}
            onChange={event => setFolder(event.target.value)}
          >
            <option value="">{t('all_project_files')}</option>
            {folders.map(path => (
              <option key={path} value={path}>
                {path}
              </option>
            ))}
          </OLFormSelect>
        </div>
      )}
      <HistoryFileTreeFolderList
        folders={mappedFileTree.folders}
        docs={mappedFileTree.docs ?? []}
        rootClassName="history-file-tree-list"
      />
    </>
  )
}
