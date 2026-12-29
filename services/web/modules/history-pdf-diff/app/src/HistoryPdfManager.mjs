import { createHash } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import { Snapshot } from 'overleaf-editor-core'
import logger from '@overleaf/logger'
import Settings from '@overleaf/settings'
import ClsiManager from '../../../../app/src/Features/Compile/ClsiManager.mjs'
import CompileManager from '../../../../app/src/Features/Compile/CompileManager.mjs'
import HistoryManager from '../../../../app/src/Features/History/HistoryManager.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'
import ProjectGetter from '../../../../app/src/Features/Project/ProjectGetter.mjs'

const BUSY_RETRY_MS = 1000
const BUSY_MAX_TRIES = 30

async function getFiles(projectId, version) {
  const snapshot = Snapshot.fromRaw(
    await HistoryManager.promises.getContentAtVersion(projectId, version)
  )
  const files = new Map()
  for (const pathname of snapshot.getFilePathnames()) {
    const file = snapshot.getFile(pathname)
    files.set(
      pathname,
      file.isEditable()
        ? { content: file.getContent({ filterTrackedDeletes: true }) }
        : { hash: file.getHash() }
    )
  }
  return files
}

function findRootPath(files, currentRootPath) {
  const isRoot = path => /^[^%\n]*\\documentclass/m.test(files.get(path)?.content)
  const texFiles = Array.from(files.keys())
    .filter(path => path.endsWith('.tex'))
    .sort((a, b) => a.split('/').length - b.split('/').length)
  return [currentRootPath, 'main.tex', ...texFiles].find(isRoot)
}

async function getCurrentRootPath(projectId, rootDocId) {
  try {
    const path = await ProjectEntityHandler.promises.getDocPathByProjectIdAndDocId(
      projectId,
      rootDocId
    )
    return path.replace(/^\//, '')
  } catch (err) {
    logger.debug({ err, projectId }, 'project without a root document')
  }
}

async function compileVersion(projectId, userId, side, query, signal) {
  const files = await getFiles(
    projectId,
    side === 'before' ? query.from : query.to
  )

  const project = await ProjectGetter.promises.getProject(projectId, {
    compiler: 1,
    imageName: 1,
    rootDoc_id: 1,
    'overleaf.history.id': 1,
  })
  const rootResourcePath = findRootPath(
    files,
    await getCurrentRootPath(projectId, project.rootDoc_id)
  )
  if (!rootResourcePath) {
    return { status: 'no-main-file' }
  }

  const { timeout, compileGroup, compileBackendClass } =
    await CompileManager.promises.getProjectCompileLimits(projectId)
  const options = { timeout, compileGroup, compileBackendClass }
  const resources = Array.from(files, ([path, { content, hash }]) =>
    hash
      ? {
          path,
          url: HistoryManager.getFilestoreBlobURL(
            project.overleaf.history.id,
            hash
          ),
        }
      : { path, content }
  )
  const clsiRequest = {
    compile: {
      options: {
        compiler: Settings.safeCompilers.includes(project.compiler)
          ? project.compiler
          : Settings.defaultLatexCompiler,
        imageName: project.imageName,
        timeout,
        enablePdfCaching: Settings.enablePdfCaching,
        compileGroup,
        metricsMethod: compileGroup,
      },
      rootResourcePath,
      resources,
    },
  }

  const folderId = createHash('sha1')
    .update(`history-pdf ${userId}`)
    .digest('hex')
    .slice(0, 24)
  const compileId = `${projectId}-${folderId}`
  const stop = () => {
    ClsiManager.promises
      .stopCompile(compileId, null, options)
      .catch(err => logger.warn({ err, projectId }, 'cannot stop a compile'))
  }

  let result
  for (let tries = 0; tries < BUSY_MAX_TRIES; tries++) {
    if (signal.aborted) return { status: 'aborted' }
    signal.addEventListener('abort', stop)
    try {
      result = await ClsiManager.promises.sendExternalRequest(
        compileId,
        clsiRequest,
        options
      )
    } finally {
      signal.removeEventListener('abort', stop)
    }
    if (result.status !== 'compile-in-progress') break
    await setTimeout(BUSY_RETRY_MS)
  }

  const pdfFile = result.outputFiles?.find(file => file.path === 'output.pdf')
  if (!pdfFile) {
    return { status: result.status }
  }
  return {
    status: result.status,
    pdfFile: {
      ...pdfFile,
      url: pdfFile.url.replace(compileId, `${projectId}/user/${folderId}`),
    },
  }
}

export default { compileVersion, findRootPath }
