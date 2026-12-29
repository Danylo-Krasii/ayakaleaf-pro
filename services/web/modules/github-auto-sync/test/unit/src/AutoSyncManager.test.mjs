import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const modulePath = '../../../app/src/AutoSyncManager.mjs'
const core = '../../../../../app/src/Features'
const github = '../../../../github-sync/app'
const userFeatures = '../../../../instance-features/app/src/UserFeatures.mjs'
const projectId = '6b3252102c6830a9900d1139'

describe('AutoSyncManager', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.state = {
      _id: 'state',
      mergeStatus: 'clean',
      lastSyncCommit: 'old',
      hasEarlierCommits: true,
    }
    ctx.completeHistory = vi.fn()
    ctx.isLoadingHistory = false
    ctx.overview = { commits: [], diverged: false, isProjectUpdated: false }
    ctx.getMergeOverview = vi.fn(async () => ctx.overview)
    ctx.updateOne = vi.fn()
    ctx.hasGitHub = true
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
    vi.doMock(userFeatures, () => ({
      userHasFeature: async (userId, feature) =>
        userId === 'owner' && feature === 'github' && ctx.hasGitHub,
    }))
    vi.doMock(`${github}/models/githubSyncProjectStates.mjs`, () => ({
      GitHubSyncProjectStates: {
        updateOne: ctx.updateOne,
        find: () => ({ lean: async () => [{ projectId }] }),
      },
    }))
    vi.doMock(`${github}/src/GitHubSyncHandler.mjs`, () => ({
      default: {
        getMergeOverview: ctx.getMergeOverview,
        completeHistory: ctx.completeHistory,
        isLoadingHistory: () => ctx.isLoadingHistory,
      },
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

  afterEach(function () {
    vi.useRealTimers()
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

  it('shows a failed sync until a sync succeeds', async function (ctx) {
    ctx.overview.commits = [{}]
    ctx.doGitMerge.mockRejectedValueOnce(new Error('GitHub is down'))
    await expect(ctx.manager.syncNow(projectId)).to.be.rejectedWith('GitHub is down')
    expect(await ctx.manager.getStatus(projectId)).to.include({ failed: true, commits: 1 })
    expect(await ctx.manager.syncNow(projectId)).to.include({ failed: false })
  })

  it('shows a failed status check and does not repeat it at once', async function (ctx) {
    ctx.getMergeOverview.mockRejectedValue(new Error('Invalid token'))
    for (let poll = 0; poll < 3; poll++) {
      expect(await ctx.manager.getStatus(projectId)).to.deep.equal({
        linked: true,
        failed: true,
        isLoadingHistory: false,
      })
    }
    expect(ctx.getMergeOverview).toHaveBeenCalledOnce()
  })

  it('repeats a failed automatic sync after one hour', async function (ctx) {
    vi.useFakeTimers()
    ctx.overview.commits = [{}]
    ctx.doGitMerge.mockRejectedValue(new Error('GitHub refuses the merge'))
    ctx.manager.start()
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(ctx.doGitMerge).toHaveBeenCalledOnce()
    expect(ctx.doGitMerge.mock.calls[0].at(-1)).to.equal(true)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(ctx.doGitMerge).toHaveBeenCalledTimes(2)
  })

  it('adds the earlier commits to an older project once', async function (ctx) {
    vi.useFakeTimers()
    ctx.state.hasEarlierCommits = false
    ctx.completeHistory.mockImplementation(async () => {
      ctx.state.hasEarlierCommits = true
    })
    ctx.manager.start()
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(ctx.completeHistory).toHaveBeenCalledOnce()
    expect(ctx.completeHistory.mock.calls[0].slice(0, 2)).to.deep.equal([
      'owner',
      projectId,
    ])
  })

  it('goes on with the sync while the earlier commits load', async function (ctx) {
    vi.useFakeTimers()
    ctx.state.hasEarlierCommits = false
    ctx.overview.commits = [{}]
    ctx.completeHistory.mockImplementation(async () => {
      ctx.isLoadingHistory = true
    })
    ctx.manager.start()
    await vi.advanceTimersByTimeAsync(48 * 60 * 60_000)
    expect(ctx.completeHistory).toHaveBeenCalledOnce()
    expect(ctx.doGitMerge).toHaveBeenCalledOnce()
  })

  it('leaves a history alone that an import still loads', async function (ctx) {
    vi.useFakeTimers()
    ctx.state.hasEarlierCommits = false
    ctx.isLoadingHistory = true
    ctx.manager.start()
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(ctx.completeHistory).not.toHaveBeenCalled()
    expect(await ctx.manager.getStatus(projectId)).to.include({
      isLoadingHistory: true,
    })
  })

  it('tries the earlier commits again one day after an error', async function (ctx) {
    vi.useFakeTimers()
    ctx.state.hasEarlierCommits = false
    ctx.overview.commits = [{}]
    ctx.completeHistory.mockRejectedValue(new Error('no space'))
    ctx.manager.start()
    await vi.advanceTimersByTimeAsync(23 * 60 * 60_000)
    expect(ctx.completeHistory).toHaveBeenCalledOnce()
    expect(ctx.doGitMerge).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000)
    expect(ctx.completeHistory).toHaveBeenCalledTimes(2)
  })

  it('stops when an administrator turns GitHub off for the owner', async function (ctx) {
    ctx.hasGitHub = false
    expect(await ctx.manager.syncNow(projectId)).to.include({ linked: false })
    expect(ctx.doGitMerge).not.toHaveBeenCalled()
  })
})
