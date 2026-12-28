import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'
import ChatApiHandler from '../../../../app/src/Features/Chat/ChatApiHandler.mjs'
import EditorRealTimeController from '../../../../app/src/Features/Editor/EditorRealTimeController.mjs'
import ProjectGetter from '../../../../app/src/Features/Project/ProjectGetter.mjs'
import UserCreator from '../../../../app/src/Features/User/UserCreator.mjs'
import UserGetter from '../../../../app/src/Features/User/UserGetter.mjs'
import UserInfoController from '../../../../app/src/Features/User/UserInfoController.mjs'
import { GitHubSyncProjectStates } from '../../../github-sync/app/models/githubSyncProjectStates.mjs'
import GitHubSyncHandler from '../../../github-sync/app/src/GitHubSyncHandler.mjs'
import HistoryManager from '../../../github-sync/app/src/HistoryManager.mjs'
import SyncStateManager from '../../../github-sync/app/src/SyncStateManager.mjs'
import { doGitMerge } from '../../../github-sync/app/src/GitMerge.mjs'
import {
  getCommitMessage,
  getNewsMessage,
  getPendingEdits,
  isDue,
} from './AutoSyncRules.mjs'

const BOT_EMAIL = 'github-sync@bot.invalid'
const STATUS_CACHE_MS = 20_000
const everyMs = 60_000 * Number(process.env.GITHUB_AUTO_SYNC_MINUTES || 5)
const quietMs = 60_000 * Number(process.env.GITHUB_AUTO_SYNC_QUIET_MINUTES || 10)

const statusCache = new Map()
const lastSaid = new Map()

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
  let entry = statusCache.get(projectId)
  if (!entry || entry.until < Date.now()) {
    entry = {
      until: Date.now() + STATUS_CACHE_MS,
      status: inspect(projectId).then(toStatus),
    }
    statusCache.set(projectId, entry)
    entry.status.catch(() => statusCache.delete(projectId))
  }
  return await entry.status
}

async function syncNow(projectId) {
  const seen = await inspect(projectId)
  if (seen) await sync(projectId, seen)
  return await getStatus(projectId)
}

async function sync(projectId, { state, owner, commits, edits }) {
  const wasConflict = state.mergeStatus === 'conflict'
  const authorIds = [...new Set(edits.flatMap(edit => edit.meta.users))]
  const authors = await UserGetter.promises.getUsers(authorIds.filter(Boolean), {
    first_name: 1,
    last_name: 1,
    email: 1,
  })

  await doGitMerge(owner, projectId, getCommitMessage(authors), wasConflict)
  statusCache.delete(projectId)

  const after = toStatus({
    state: await SyncStateManager.getProjectState(projectId),
    commits: [],
    edits: [],
  })
  if (after.status === 'conflict') {
    await say(
      projectId,
      `GitHub and this project changed the same lines, so the sync stopped. Merge the branch on GitHub: ${after.branchUrl}`
    )
  } else if (wasConflict) {
    await say(projectId, 'The GitHub conflict is solved. The sync works again.')
  } else if (commits.length > 0) {
    await say(projectId, getNewsMessage(commits))
  }
}

async function getBot() {
  return (
    (await UserGetter.promises.getUserByMainEmail(BOT_EMAIL)) ??
    (await UserCreator.promises.createNewUser({
      email: BOT_EMAIL,
      first_name: 'GitHub',
      last_name: 'Sync',
      analyticsId: 'github-sync-bot',
    }))
  )
}

async function say(projectId, content) {
  if (lastSaid.get(projectId) === content) return
  lastSaid.set(projectId, content)
  try {
    const bot = await getBot()
    const message = await ChatApiHandler.promises.sendGlobalMessage(
      projectId,
      bot._id.toString(),
      content
    )
    message.user = UserInfoController.formatPersonalInfo(bot)
    EditorRealTimeController.emitToRoom(projectId, 'new-chat-message', message)
  } catch (err) {
    logger.warn({ err, projectId }, 'GitHub auto sync: chat message failed')
  }
}

async function syncDueProjects() {
  const states = await GitHubSyncProjectStates.find({}, { projectId: 1 }).lean()
  for (const state of states) {
    const projectId = state.projectId.toString()
    try {
      const seen = await inspect(projectId)
      if (!seen) continue
      if (seen.diverged) {
        await say(
          projectId,
          'The history on GitHub was rewritten, so the automatic sync stopped. Use the GitHub button to combine it with this project.'
        )
      } else if (seen.state.mergeStatus === 'conflict' || isDue(seen, quietMs)) {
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
