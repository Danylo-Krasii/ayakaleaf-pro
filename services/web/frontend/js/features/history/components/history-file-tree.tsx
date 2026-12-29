import { useMemo } from 'react'
import { orderBy, reduce } from 'lodash'
import { useHistoryContext } from '../context/history-context'
import {
  fileTreeDiffToFileTreeData,
  reducePathsToTree,
} from '../utils/file-tree'
import HistoryFileTreeFolderList from './file-tree/history-file-tree-folder-list'
import OLFormCheckbox from '@/shared/components/ol/ol-form-checkbox'
import { useTranslation } from 'react-i18next'

export default function HistoryFileTree() {
  const { t } = useTranslation()
  const { selection, paperFolder, showAllFiles, setShowAllFiles } =
    useHistoryContext()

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
      {paperFolder && (
        <div className="history-file-tree-scope">
          <OLFormCheckbox
            id="history-show-all-files"
            checked={showAllFiles}
            onChange={() => setShowAllFiles(!showAllFiles)}
            label={t('show_all_project_files')}
          />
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
