import { FileDiff, FileUnchanged } from './file'
import { UpdateRange, Version } from './update'
import { Nullable } from '../../../../../../types/utils'

export interface Selection {
  updateRange: UpdateRange | null
  comparing: boolean
  ticked?: UpdateRange[]
  compared?: UpdateRange[]
  clicked?: Version
  files: FileDiff[]
  isPaperChanged?: boolean
  selectedFile?: FileDiff
  previouslySelectedPathname: Nullable<FileUnchanged['pathname']>
}
