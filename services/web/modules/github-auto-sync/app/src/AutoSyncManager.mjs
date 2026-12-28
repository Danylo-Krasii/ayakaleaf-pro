import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'
import ProjectGetter from '../../../../app/src/Features/Project/ProjectGetter.mjs'
import UserGetter from '../../../../app/src/Features/User/UserGetter.mjs'
import { GitHubSyncProjectStates } from '../../../github-sync/app/models/githubSyncProjectStates.mjs'
import GitHubSyncHandler from '../../../github-sync/app/src/GitHubSyncHandler.mjs'
import HistoryManager from '../../../github-sync/app/src/HistoryManager.mjs'
import SyncStateManager from '../../../github-sync/app/src/SyncStateManager.mjs'
import { doGitMerge } from '../../../github-sync/app/src/GitMerge.mjs'
import { getCommitMessage, getPendingEdits, isDue } from './AutoSyncRules.mjs'

const STATUS_CACHE_MS = 20_000
const everyMs = 60_000 * Number(process.env.GITHUB_AUTO_SYNC_MINUTES || 5)
const quietMs = 60_000 * Number(process.env.GITHUB_AUTO_SYNC_QUIET_MINUTES || 10)

const statusCache = new Map()

// The sync runs with the GitHub account of the project owner, whoever asks. A
// new owner did not agree to that, so it stops when the project changes hands
async function inspect(projectId) {
  const state = await SyncStateManager.getProjectState(projectId)
  const project =
    state && (await ProjectGetter.promises.getProject(projectId, { owner_ref: 1 }))
  if (!project) return null

  const owner = project.owner_ref.toString()
  if (state.linkedBy && state.linkedBy.toString() !== owner) return null

  const overview = await GitHubSyncHandler.getMergeOverview(owner, projectId)
  if (state.mergeStatus === 'diverged' && overview?.diverged === false) {
    await GitHubSyncProjectStates.updateOne(
      { _id: state._id, mergeStatus: 'diverged' },
      { $set: { mergeStatus: 'clean' } }
    )
    state.mergeStatus = 'clean'
  }
  const edits = overview?.isProjectUpdated
    ? getPendingEdits(
        await HistoryManager.getUpdates(projectId),
        state.lastSyncVersion
      )
    : []
  return {
    state,
    owner,
    edits,
    commits: overview?.commits ?? [],
    diverged: overview?.diverged ?? false,
  }
}

function toStatus(seen) {
  if (!seen) return { linked: false }
  const { repoFullName, defaultBranchName, lastSyncCommit, unmergedBranchName } =
    seen.state
  return {
    linked: true,
    status: seen.diverged ? 'diverged' : seen.state.mergeStatus,
    commits: seen.commits.length,
    edited: seen.edits.length > 0,
    lastSyncCommit,
    branchUrl:
      unmergedBranchName &&
      `${Settings.githubSync.url}/${repoFullName}/compare/${defaultBranchName}...${unmergedBranchName}`,
  }
}

async function getStatus(projectId) {
  const entry = statusCache.get(projectId)
  if (entry && entry.until >= Date.now()) return await entry.status
  return await cacheStatus(projectId, inspect(projectId).then(toStatus))
}

function cacheStatus(projectId, status) {
  statusCache.set(projectId, { until: Date.now() + STATUS_CACHE_MS, status })
  status.catch(() => statusCache.delete(projectId))
  return status
}

async function syncNow(projectId) {
  const seen = await inspect(projectId)
  if (seen) await sync(projectId, seen)
  return await getStatus(projectId)
}

async function sync(projectId, { state, owner, edits }) {
  const authorIds = [...new Set(edits.flatMap(edit => edit.meta.users))]
  const authors = await UserGetter.promises.getUsers(authorIds.filter(Boolean), {
    first_name: 1,
    last_name: 1,
    email: 1,
  })

  await doGitMerge(
    owner,
    projectId,
    getCommitMessage(authors),
    state.mergeStatus === 'conflict'
  )
  cacheStatus(
    projectId,
    SyncStateManager.getProjectState(projectId).then(state =>
      toStatus({ state, commits: [], edits: [] })
    )
  )
}

async function syncDueProjects() {
  const states = await GitHubSyncProjectStates.find({}, { projectId: 1 }).lean()
  for (const state of states) {
    const projectId = state.projectId.toString()
    try {
      const seen = await inspect(projectId)
      if (!seen || seen.diverged) continue
      if (seen.state.mergeStatus === 'conflict' || isDue(seen, quietMs)) {
        await sync(projectId, seen)
      }
    } catch (err) {
      logger.warn({ err, projectId }, 'GitHub auto sync failed')
    }
  }
}

function start() {
  if (!(everyMs > 0)) return
  setTimeout(async () => {
    try {
      await syncDueProjects()
    } catch (err) {
      logger.warn({ err }, 'GitHub auto sync failed')
    }
    start()
  }, everyMs).unref()
}

export default { getStatus, syncNow, start }
