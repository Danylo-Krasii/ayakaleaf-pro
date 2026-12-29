import { FileDiff, FileUnchanged } from './file'
import { UpdateRange } from './update'
import { Nullable } from '../../../../../../types/utils'

export interface Selection {
  updateRange: UpdateRange | null
  comparing: boolean
  ticked?: UpdateRange[]
  compared?: UpdateRange[]
  files: FileDiff[]
  selectedFile?: FileDiff
  previouslySelectedPathname: Nullable<FileUnchanged['pathname']>
}
