import { useMemo } from 'react'
import { orderBy, reduce } from 'lodash'
import { useHistoryContext } from '../context/history-context'
import {
  fileTreeDiffToFileTreeData,
  reducePathsToTree,
} from '../utils/file-tree'
import HistoryFileTreeFolderList from './file-tree/history-file-tree-folder-list'
import FolderPicker from './file-tree/folder-picker'

export default function HistoryFileTree() {
  const { selection, folders } = useHistoryContext()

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
      {folders.length > 0 && <FolderPicker />}
      <HistoryFileTreeFolderList
        folders={mappedFileTree.folders}
        docs={mappedFileTree.docs ?? []}
        rootClassName="history-file-tree-list"
      />
    </>
  )
}
