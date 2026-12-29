import type { FileDiff } from '../services/types/file'
import { fileFinalPathname } from './file-diff'

export const isInFolder = (pathname: string, folder: string | null) =>
  folder === null || pathname.startsWith(`${folder}/`)

export function filesInFolder(files: FileDiff[], folder: string | null) {
  const inside = files.filter(
    file =>
      isInFolder(file.pathname, folder) ||
      isInFolder(fileFinalPathname(file), folder)
  )
  return inside.length > 0 ? inside : files
}
