import { isUtf8 } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import Settings from '@overleaf/settings'
import { fetchJson } from '@overleaf/fetch-utils'
import RedisWrapper from '@overleaf/redis-wrapper'
import DocumentUpdaterHandler from '../../../../app/src/Features/DocumentUpdater/DocumentUpdaterHandler.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'
import UpdateMerger from '../../../../app/src/Features/ThirdPartyDataStore/UpdateMerger.mjs'
import FileTypeManager from '../../../../app/src/Features/Uploads/FileTypeManager.mjs'
import HistoryManager from './HistoryManager.mjs'
import { getPulledTextOps } from './PulledTextOps.mjs'

const rclient = RedisWrapper.createClient(Settings.redis.documentupdater)

// Writes a pulled file into the project. A document is merged with the text that
// people typed since `version`, the version that was exported to GitHub. Any
// other file is replaced.
export async function mergePulledFile({
  userId,
  projectId,
  path,
  fsPath,
  exportedFile,
  version,
}) {
  const replace = () =>
    UpdateMerger.promises._mergeUpdate(userId, projectId, `/${path}`, fsPath, 'github')

  const { docs } = await ProjectEntityHandler.promises.getAllEntities(projectId)
  const doc = docs.find(entry => entry.path === `/${path}`)?.doc
  if (!doc) return await replace()

  const blob = await readFile(fsPath)
  const pulled = blob.toString()
  if (!isUtf8(blob) || !FileTypeManager.isEditable(pulled)) return await replace()

  const docId = doc._id.toString()
  const live = await fetchJson(
    `${Settings.apis.documentupdater.url}/project/${projectId}/doc/${docId}?fromVersion=-1`
  )
  if (live.type === 'history-ot') return await replace()

  const base = exportedFile
    ? (exportedFile.data?.content ??
      Buffer.from(
        await HistoryManager.getProjectFileBuffer(projectId, version, path),
        'base64'
      ).toString())
    : ''
  const op = getPulledTextOps(
    base,
    live.lines.join('\n'),
    pulled.replace(/\r\n?/g, '\n')
  )
  if (op.length === 0) return

  // Queue the change for the version it was computed from, like an edit in the
  // browser: the document updater then keeps whatever was typed meanwhile
  const update = {
    doc: docId,
    op,
    v: live.version,
    meta: { user_id: userId, type: 'external', source: 'github', ts: Date.now() },
  }
  await rclient.rpush(`PendingProjectUpdates:{${projectId}}`, JSON.stringify(update))
  await DocumentUpdaterHandler.promises.flushDocToMongo(projectId, docId)
}
