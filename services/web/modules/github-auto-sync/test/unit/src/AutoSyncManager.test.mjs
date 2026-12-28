import { beforeEach, describe, expect, it, vi } from 'vitest'

const modulePath = '../../../app/src/AutoSyncManager.mjs'
const core = '../../../../../app/src/Features'
const github = '../../../../github-sync/app'
const projectId = '6b3252102c6830a9900d1139'

describe('AutoSyncManager', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.state = { _id: 'state', mergeStatus: 'clean', lastSyncCommit: 'old' }
    ctx.overview = { commits: [], diverged: false, isProjectUpdated: false }
    ctx.getMergeOverview = vi.fn(async () => ctx.overview)
    ctx.updateOne = vi.fn()
    ctx.doGitMerge = vi.fn(async () => {
      ctx.state = { ...ctx.state, lastSyncCommit: 'new' }
      ctx.overview = { ...ctx.overview, diverged: true }
    })
    vi.doMock(`${core}/Project/ProjectGetter.mjs`, () => ({
      default: { promises: { getProject: async () => ({ owner_ref: 'owner' }) } },
    }))
    vi.doMock(`${core}/User/UserGetter.mjs`, () => ({
      default: { promises: { getUsers: async () => [] } },
    }))
    vi.doMock(`${github}/models/githubSyncProjectStates.mjs`, () => ({
      GitHubSyncProjectStates: { updateOne: ctx.updateOne },
    }))
    vi.doMock(`${github}/src/GitHubSyncHandler.mjs`, () => ({
      default: { getMergeOverview: ctx.getMergeOverview },
    }))
    vi.doMock(`${github}/src/HistoryManager.mjs`, () => ({
      default: { getUpdates: async () => [] },
    }))
    vi.doMock(`${github}/src/SyncStateManager.mjs`, () => ({
      default: { getProjectState: async () => ({ ...ctx.state }) },
    }))
    vi.doMock(`${github}/src/GitMerge.mjs`, () => ({
      doGitMerge: ctx.doGitMerge,
    }))
    ctx.manager = (await import(modulePath)).default
  })

  it('does not ask GitHub again right after a sync', async function (ctx) {
    const status = await ctx.manager.syncNow(projectId)
    expect(status).to.include({ status: 'clean', lastSyncCommit: 'new' })
    expect(await ctx.manager.getStatus(projectId)).to.deep.equal(status)
    expect(ctx.getMergeOverview).toHaveBeenCalledOnce()
  })

  it('leaves the diverged state when GitHub has the last commit', async function (ctx) {
    ctx.state.mergeStatus = 'diverged'
    expect(await ctx.manager.getStatus(projectId)).to.include({ status: 'clean' })
    expect(ctx.updateOne).toHaveBeenCalledWith(
      { _id: 'state', mergeStatus: 'diverged' },
      { $set: { mergeStatus: 'clean' } }
    )
  })

  it('keeps the diverged state after a rewritten history', async function (ctx) {
    ctx.state.mergeStatus = 'diverged'
    ctx.overview.diverged = true
    expect(await ctx.manager.getStatus(projectId)).to.include({
      status: 'diverged',
    })
    expect(ctx.updateOne).not.toHaveBeenCalled()
  })
})
