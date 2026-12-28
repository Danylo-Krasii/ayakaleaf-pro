import { isUtf8 } from 'node:buffer'
import { readFile, stat } from 'node:fs/promises'
import Settings from '@overleaf/settings'
import { fetchJson } from '@overleaf/fetch-utils'
import RedisWrapper from '@overleaf/redis-wrapper'
import DocumentUpdaterHandler from '../../../../app/src/Features/DocumentUpdater/DocumentUpdaterHandler.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'
import UpdateMerger from '../../../../app/src/Features/ThirdPartyDataStore/UpdateMerger.mjs'
import HistoryManager from './HistoryManager.mjs'
import { getPulledTextOps } from './PulledTextOps.mjs'

const rclient = RedisWrapper.createClient(Settings.redis.documentupdater)

// Writes a pulled file into the project. A document that existed at `version`,
// the version that was exported to GitHub, is merged with the text that people
// typed since then. Any other file is replaced.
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
  if (!doc || !exportedFile) return await replace()
  if ((await stat(fsPath)).size > Settings.max_doc_length) return await replace()

  const blob = await readFile(fsPath)
  if (!isUtf8(blob) || blob.includes(0)) return await replace()

  const docId = doc._id.toString()
  const live = await fetchJson(
    `${Settings.apis.documentupdater.url}/project/${projectId}/doc/${docId}?fromVersion=-1`
  )
  if (live.type === 'history-ot') return await replace()

  const base =
    exportedFile.data?.content ??
    Buffer.from(
      await HistoryManager.getProjectFileBuffer(projectId, version, path),
      'base64'
    ).toString()
  const op = getPulledTextOps(
    base,
    live.lines.join('\n'),
    blob.toString().replace(/\r\n?/g, '\n')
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
  await rclient.rpush('pending-updates-list', projectId.toString())
  await DocumentUpdaterHandler.promises.flushDocToMongo(projectId, docId)
}
