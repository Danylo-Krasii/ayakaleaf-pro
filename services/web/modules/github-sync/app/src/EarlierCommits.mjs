import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { isUtf8 } from 'node:buffer'
import fs from 'node:fs/promises'
import Path from 'node:path'
import { promisify } from 'node:util'
import _ from 'lodash'
import mongodb from 'mongodb-legacy'
import pLimit from 'p-limit'
import core from 'overleaf-editor-core'
import diff from 'overleaf-editor-core/lib/diff_as_text_operation.js'
import logger from '@overleaf/logger'
import Settings from '@overleaf/settings'
import { fetchJson, fetchNothing } from '@overleaf/fetch-utils'
import { db } from '../../../../app/src/infrastructure/mongodb.mjs'
import { Project } from '../../../../app/src/models/Project.mjs'
import DocumentUpdaterHandler from '../../../../app/src/Features/DocumentUpdater/DocumentUpdaterHandler.mjs'
import FileTypeManager from '../../../../app/src/Features/Uploads/FileTypeManager.mjs'
import HistoryManager from '../../../../app/src/Features/History/HistoryManager.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'
import ProjectGetter from '../../../../app/src/Features/Project/ProjectGetter.mjs'
import SafePath from '../../../../app/src/Features/Project/SafePath.mjs'
import api from './GitHubApiClient.mjs'
import { SyncLockManager } from './GitMerge.mjs'
import SyncStateManager from './SyncStateManager.mjs'

const { ObjectId } = mongodb
const { Change, StringFileData, safePathname } = core
const execFileAsync = promisify(execFile)

const MAX_COMMITS = 500
const MAX_REPO_SIZE_KB = 1024 * 1024
const IMPORT_CLONE_TIMEOUT_MS = 5 * 60 * 1000
const CLONE_TIMEOUT_MS = 3 * 60 * 60 * 1000
const CHANGES_PER_REQUEST = 25
const MAX_CONCURRENCY = 5

async function git(args, options = {}) {
  const { stdout } = await execFileAsync('git', args, {
    maxBuffer: Settings.maxUploadSize,
    ...options,
  })
  return stdout
}

async function cloneRepo({ token, repoFullName, branch }, dir, timeout) {
  const { url } = Settings.githubSync
  const credentials = Buffer.from(`x-access-token:${token}`).toString('base64')
  const config = {
    [`http.${url}/.extraHeader`]: `Authorization: Basic ${credentials}`,
  }
  if (process.env.GITHUB_SYNC_PROXY_URL) {
    config['http.proxy'] = process.env.GITHUB_SYNC_PROXY_URL
  }
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_COUNT: `${Object.keys(config).length}`,
  }
  Object.entries(config).forEach(([key, value], index) => {
    env[`GIT_CONFIG_KEY_${index}`] = key
    env[`GIT_CONFIG_VALUE_${index}`] = value
  })
  const gitDir = Path.join(dir, 'repo.git')
  await git(
    [
      'clone',
      '--quiet',
      '--bare',
      '--single-branch',
      '--no-tags',
      `--depth=${MAX_COMMITS}`,
      `--branch=${branch}`,
      '--',
      `${url}/${repoFullName}.git`,
      gitDir,
    ],
    { env, timeout }
  )
  return gitDir
}

async function readCommits(gitDir, head) {
  const log = await git([
    '--git-dir',
    gitDir,
    'log',
    '--first-parent',
    '-m',
    '--reverse',
    '--raw',
    '--no-abbrev',
    '-M',
    '-z',
    '--format=%x01%H%x02%an%x02%ct%x02%s%x02',
    head,
    '--',
  ])
  return log
    .split('\x01')
    .slice(1)
    .map(text => {
      const [commit, author, time, message, ...rest] = text.split('\x02')
      const parts = rest.join('\x02').split('\0')
      const files = []
      for (let i = 0; i < parts.length; i++) {
        if (!/^\n?:/.test(parts[i])) continue
        const [, mode, oldSha, newSha, status] = parts[i].trim().split(' ')
        const oldPath = parts[++i]
        const newPath = status.startsWith('R') ? parts[++i] : oldPath
        files.push({ oldPath, newPath, oldSha, newSha, mode })
      }
      return { commit, author, time: Number(time) * 1000, message, files }
    })
}

const isImported = (path, mode) =>
  mode.startsWith('100') &&
  !FileTypeManager.shouldIgnore(`/${path}`) &&
  SafePath.isAllowedLength(`/${path}`) &&
  SafePath.isCleanPath(`/${path}`) &&
  safePathname.isClean(path)

async function readFile(gitDir, sha, path) {
  let content
  try {
    content = await git(['--git-dir', gitDir, 'cat-file', 'blob', sha], {
      encoding: 'buffer',
    })
  } catch (err) {
    if (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return null
    throw err
  }
  let text
  if (
    isUtf8(content) &&
    FileTypeManager.isEditable(content.toString(), { filename: path })
  ) {
    text = content.toString().replace(/\r\n?/g, '\n')
    content = Buffer.from(text)
  }
  const hash = createHash('sha1')
    .update(`blob ${content.length}\0`)
    .update(content)
    .digest('hex')
  return { content, text, hash }
}

function getTreeId(files) {
  const id = createHash('sha1')
  for (const path of [...files.keys()].sort()) {
    id.update(`${path}\0${files.get(path)}\0`)
  }
  return id.digest('hex')
}

export async function buildChanges(gitDir, head, saveBlob) {
  const limit = pLimit(MAX_CONCURRENCY)
  const known = new Map()
  const changes = []
  const treeIds = []
  let lastTime = 0

  for (const { files, ...commit } of await readCommits(gitDir, head)) {
    const removed = []
    const moved = []
    const added = []
    const edited = []
    const present = []

    const toOperations = async ({ oldPath, newPath, oldSha, newSha, mode }) => {
      const file = isImported(newPath, mode)
        ? await readFile(gitDir, newSha, newPath)
        : null
      const old = known.has(oldPath)
        ? await readFile(gitDir, oldSha, oldPath)
        : null
      if (!old && !file) return
      if (file) present.push([newPath, file.hash])

      const isSame = old?.hash === file?.hash
      if (old && file && (isSame || (old.text != null && file.text != null))) {
        if (oldPath !== newPath) {
          moved.push({ pathname: oldPath, newPathname: newPath })
        }
        if (!isSame) {
          const operation = diff.diffAsTextOperation(
            new StringFileData(old.text),
            file.text
          )
          edited.push({ pathname: newPath, ...operation.toJSON() })
        }
        return
      }
      if (old) removed.push({ pathname: oldPath, newPathname: '' })
      if (file) {
        await saveBlob(file.hash, file.content)
        added.push({ pathname: newPath, file: { hash: file.hash } })
      }
    }
    await Promise.all(files.map(file => limit(toOperations, file)))

    for (const { pathname } of [...removed, ...moved]) known.delete(pathname)
    for (const [path, hash] of present) known.set(path, hash)

    const operations = [removed, moved, added, edited].flatMap(list =>
      _.sortBy(list, 'pathname')
    )
    if (operations.length === 0) continue
    lastTime = Math.max(lastTime, commit.time)
    changes.push({
      operations,
      timestamp: new Date(lastTime).toISOString(),
      authors: [],
      v2Authors: [],
      origin: {
        kind: 'git-commit',
        commit: commit.commit,
        author: commit.author,
        message: commit.message,
      },
    })
    treeIds.push(getTreeId(known))
  }
  return { changes, treeIds }
}

export function findImport(oldChanges, { changes, treeIds }) {
  const files = new Map()
  let found = null
  for (const [index, { operations, timestamp }] of oldChanges.entries()) {
    for (const { pathname, file } of operations) {
      if (!file) return found
      files.set(pathname, file.hash)
    }
    const treeId = getTreeId(files)
    const commit = treeIds.findLastIndex(
      (id, i) => id === treeId && changes[i].timestamp <= timestamp
    )
    if (commit !== -1) found = { version: index + 1, commits: commit + 1 }
  }
  return found
}

async function getChangesSince(historyId, since) {
  const all = []
  let hasMore = true
  while (hasMore) {
    const page = await HistoryManager.promises.getChangesWithHistoryId(
      historyId,
      { since: since + all.length }
    )
    all.push(...page.changes)
    hasMore = page.hasMore && page.changes.length > 0
  }
  return all
}

async function getFiles(historyId) {
  const { url, user, pass: password } = Settings.apis.v1_history
  const { files } = await fetchJson(
    `${url}/projects/${historyId}/latest/content`,
    { basicAuth: { user, password }, signal: AbortSignal.timeout(60 * 1000) }
  )
  return _.mapValues(files, file => _.omit(file, 'metadata'))
}

async function sendChanges(historyId, changes, version) {
  const { url, user, pass: password } = Settings.apis.v1_history
  for (const json of _.chunk(changes, CHANGES_PER_REQUEST)) {
    await fetchNothing(
      `${url}/projects/${historyId}/legacy_changes?end_version=${version}`,
      {
        method: 'POST',
        basicAuth: { user, password },
        json,
        signal: AbortSignal.timeout(60 * 1000),
      }
    )
    version += json.length
  }
}

async function moveVersions(projectId, start) {
  const offset = start.commits - start.version
  await db.projectHistoryLabels.updateMany(
    { project_id: new ObjectId(projectId) },
    [
      {
        $set: {
          version: { $max: [{ $add: ['$version', offset] }, start.commits] },
        },
      },
    ]
  )
  const state = await SyncStateManager.getProjectState(projectId)
  if (!state) return
  await SyncStateManager.updateProjectState(projectId, {
    lastSyncVersion: state.lastSyncVersion + offset,
    conflictVersion: state.conflictVersion && state.conflictVersion + offset,
  })
}

export async function replaceHistory(projectId, gitDir, head, isNew) {
  const project = await ProjectGetter.promises.getProject(projectId, {
    overleaf: 1,
    rootFolder: 1,
  })
  const oldId = project.overleaf.history.id
  const newId = await HistoryManager.promises.initializeProject(
    new ObjectId().toString()
  )
  const limit = pLimit(MAX_CONCURRENCY)
  const copyBlobs = hashes =>
    Promise.all(
      Array.from(hashes, hash =>
        limit(() => HistoryManager.promises.copyBlob(oldId, newId, hash))
      )
    )
  let isSwitched = false

  try {
    const history = await buildChanges(gitDir, head, async (hash, content) => {
      const path = Path.join(gitDir, `${hash}-${new ObjectId()}`)
      await fs.writeFile(path, content)
      await HistoryManager.promises.uploadBlobFromDisk(
        newId,
        hash,
        content.length,
        path
      )
      await fs.rm(path)
    })
    await HistoryManager.promises.flushProject(projectId)
    const oldChanges = await getChangesSince(oldId, 0)
    const start = isNew
      ? { version: oldChanges.length, commits: history.changes.length }
      : findImport(oldChanges, history)
    if (!start) {
      await HistoryManager.promises.deleteProject(newId, newId)
      return
    }
    await sendChanges(newId, history.changes.slice(0, start.commits), 0)
    const { files } = ProjectEntityHandler.getAllEntitiesFromProject(project)
    await copyBlobs(new Set(files.map(({ file }) => file.hash)))

    await SyncLockManager.promises.runWithLock('gitSync', projectId, async () => {
      await DocumentUpdaterHandler.promises.flushProjectToMongoAndDelete(
        projectId
      )
      await HistoryManager.promises.flushProject(projectId)
      const laterChanges = await getChangesSince(oldId, start.version)
      const hashes = new Set()
      for (const change of laterChanges) {
        Change.mustFromRaw(change).findBlobHashes(hashes)
      }
      await copyBlobs(hashes)
      await sendChanges(newId, laterChanges, start.commits)
      if (!isNew && !_.isEqual(await getFiles(oldId), await getFiles(newId))) {
        throw new Error('the new history does not end with the same files')
      }

      isSwitched = true
      await Project.updateOne(
        { _id: projectId },
        { $set: { 'overleaf.history.id': newId } }
      ).exec()
      await moveVersions(projectId, start)
    })
  } catch (err) {
    if (!isSwitched) {
      await HistoryManager.promises.deleteProject(newId, newId)
    }
    throw err
  }

  await DocumentUpdaterHandler.promises.flushProjectToMongoAndDelete(projectId)
  await HistoryManager.promises.deleteProject(projectId, oldId)
  await HistoryManager.promises.resyncProject(projectId, { force: true })
}

export async function hasEarlierCommits(projectId) {
  const { changes } = await HistoryManager.promises.getChanges(projectId)
  return changes[0]?.origin?.kind === 'git-commit'
}

export async function addEarlierCommits(
  projectId,
  { head, ...repo },
  isNew = false
) {
  const size = await api.getRepoSize(repo.token, repo.repoFullName)
  if (size > MAX_REPO_SIZE_KB) {
    logger.warn({ projectId, size }, 'repository too large for its history')
    return
  }
  const dir = await fs.mkdtemp(
    Path.join(Settings.path.dumpFolder, 'github-commits-')
  )
  try {
    const gitDir = await cloneRepo(
      repo,
      dir,
      isNew ? IMPORT_CLONE_TIMEOUT_MS : CLONE_TIMEOUT_MS
    )
    await replaceHistory(projectId, gitDir, head, isNew)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
