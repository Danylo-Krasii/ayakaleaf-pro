import moment from 'moment'
import type { Folder } from '../../../../../types/folder'
import type { FileDiff } from '../services/types/file'
import type { LoadedUpdate, ProjectOp, Update } from '../services/types/update'
import { fileFinalPathname } from './file-diff'

export const listFolders = ({ folders }: Folder, parent = ''): string[] =>
  folders
    .flatMap(folder => {
      const path = `${parent}${folder.name}`
      return [path, ...listFolders(folder, `${path}/`)]
    })
    .sort()

export const listParents = (path: string) =>
  path
    .split('/')
    .slice(0, -1)
    .map((_, index, names) => names.slice(0, index + 1).join('/'))

export const isInFolders = (pathname: string, folders: string[]) =>
  folders.some(folder => folder === '' || pathname.startsWith(`${folder}/`))

export const getChangedPaths = ({ add, rename, remove }: ProjectOp) =>
  [
    rename?.pathname,
    rename?.newPathname,
    add?.pathname,
    remove?.pathname,
  ].filter(path => path !== undefined)

export function filesInFolders(files: FileDiff[], folders: string[]) {
  const inside = files.filter(
    file =>
      isInFolders(file.pathname, folders) ||
      isInFolders(fileFinalPathname(file), folders)
  )
  return inside.length > 0 ? inside : files
}

export function updatesInFolders(updates: LoadedUpdate[], folders: string[]) {
  return updates
    .filter(
      ({ pathnames, project_ops: ops, labels }) =>
        labels.length > 0 ||
        [...pathnames, ...ops.flatMap(getChangedPaths)].some(path =>
          isInFolders(path, folders)
        )
    )
    .map((update, index, shown) => ({
      ...update,
      meta: {
        ...update.meta,
        first_in_day:
          index === 0 ||
          !moment(shown[index - 1].meta.end_ts).isSame(
            update.meta.end_ts,
            'day'
          )
            ? (true as const)
            : undefined,
      },
    }))
}

export function followRenames(folder: string, updates: Update[]) {
  const folders = new Set([folder])
  if (folder === '') return [folder]
  for (const { rename } of updates.flatMap(update => update.project_ops)) {
    if (!rename) continue
    for (const known of folders) {
      if (!isInFolders(rename.newPathname, [known])) continue
      const inside = rename.newPathname.slice(known.length)
      const oldPath = `/${rename.pathname}`
      if (oldPath.endsWith(inside)) {
        folders.add(oldPath.slice(1, -inside.length))
      }
    }
  }
  return Array.from(folders)
}
