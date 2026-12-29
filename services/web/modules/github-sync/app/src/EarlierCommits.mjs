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
import { fetchNothing } from '@overleaf/fetch-utils'
import { Project } from '../../../../app/src/models/Project.mjs'
import DocumentUpdaterHandler from '../../../../app/src/Features/DocumentUpdater/DocumentUpdaterHandler.mjs'
import FileTypeManager from '../../../../app/src/Features/Uploads/FileTypeManager.mjs'
import HistoryManager from '../../../../app/src/Features/History/HistoryManager.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'
import ProjectGetter from '../../../../app/src/Features/Project/ProjectGetter.mjs'
import SafePath from '../../../../app/src/Features/Project/SafePath.mjs'
import api from './GitHubApiClient.mjs'

const { ObjectId } = mongodb
const { StringFileData, safePathname } = core
const execFileAsync = promisify(execFile)

const MAX_COMMITS = 500
const MAX_REPO_SIZE_KB = 1024 * 1024
const CLONE_TIMEOUT_MS = 5 * 60 * 1000
const CHANGES_PER_REQUEST = 25
const MAX_CONCURRENCY = 5

async function git(args, options = {}) {
  const { stdout } = await execFileAsync('git', args, {
    maxBuffer: Settings.maxUploadSize,
    ...options,
  })
  return stdout
}

async function cloneRepo({ token, repoFullName, branch }, dir) {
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
    { env, timeout: CLONE_TIMEOUT_MS }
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

export async function buildChanges(gitDir, head, saveBlob) {
  const limit = pLimit(MAX_CONCURRENCY)
  const known = new Set()
  const changes = []
  let lastTime = 0

  for (const { files, ...commit } of await readCommits(gitDir, head)) {
    const removed = []
    const moved = []
    const added = []
    const edited = []

    const toOperations = async ({ oldPath, newPath, oldSha, newSha, mode }) => {
      const file = isImported(newPath, mode)
        ? await readFile(gitDir, newSha, newPath)
        : null
      const old = known.has(oldPath)
        ? await readFile(gitDir, oldSha, oldPath)
        : null
      if (!old && !file) return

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
    for (const { newPathname } of moved) known.add(newPathname)
    for (const { pathname } of added) known.add(pathname)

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
  }
  return changes
}

async function sendChanges(historyId, changes) {
  const { url, user, pass: password } = Settings.apis.v1_history
  let version = 0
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

export async function replaceHistory(projectId, gitDir, head) {
  const project = await ProjectGetter.promises.getProject(projectId, {
    overleaf: 1,
    rootFolder: 1,
  })
  const importHistoryId = project.overleaf.history.id
  const historyId = await HistoryManager.promises.initializeProject(
    new ObjectId().toString()
  )

  try {
    const changes = await buildChanges(gitDir, head, async (hash, content) => {
      const path = Path.join(gitDir, `${hash}-${new ObjectId()}`)
      await fs.writeFile(path, content)
      await HistoryManager.promises.uploadBlobFromDisk(
        historyId,
        hash,
        content.length,
        path
      )
      await fs.rm(path)
    })
    await sendChanges(historyId, changes)

    const limit = pLimit(MAX_CONCURRENCY)
    const { files } = ProjectEntityHandler.getAllEntitiesFromProject(project)
    await Promise.all(
      files.map(({ file }) =>
        limit(() =>
          HistoryManager.promises.copyBlob(importHistoryId, historyId, file.hash)
        )
      )
    )
    await DocumentUpdaterHandler.promises.flushProjectToMongoAndDelete(projectId)
  } catch (err) {
    await HistoryManager.promises.deleteProject(historyId, historyId)
    throw err
  }

  await Project.updateOne(
    { _id: projectId },
    { $set: { 'overleaf.history.id': historyId } }
  ).exec()
  await HistoryManager.promises.deleteProject(projectId, importHistoryId)
  await HistoryManager.promises.resyncProject(projectId)
}

export async function addEarlierCommits(projectId, { head, ...repo }) {
  const size = await api.getRepoSize(repo.token, repo.repoFullName)
  if (size > MAX_REPO_SIZE_KB) {
    logger.warn({ projectId, size }, 'repository too large for its history')
    return
  }
  const dir = await fs.mkdtemp(
    Path.join(Settings.path.dumpFolder, 'github-commits-')
  )
  try {
    const gitDir = await cloneRepo(repo, dir)
    await replaceHistory(projectId, gitDir, head)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
