import { beforeEach, describe, expect, it, vi } from 'vitest'

const modulePath = '../../../app/src/TrackChangesController.mjs'
const core = '../../../../../app/src'

describe('TrackChangesController', function () {
  beforeEach(async function (ctx) {
    ctx.calls = []
    ctx.save = vi.fn(async () => ctx.calls.push('saved'))
    vi.doMock(
      `${core}/Features/DocumentUpdater/DocumentUpdaterHandler.mjs`,
      () => ({ default: { promises: { acceptChanges: ctx.save } } })
    )
    vi.doMock(`${core}/Features/Editor/EditorRealTimeController.mjs`, () => ({
      default: { emitToRoom: () => ctx.calls.push('announced') },
    }))
    ctx.req = {
      params: {
        project_id: '6b3252102c6830a9900d1139',
        doc_id: '6b3252102c6830a9900d1140',
      },
      body: { change_ids: ['6b3252102c6830a9900d1141'] },
    }
    ctx.res = { sendStatus: vi.fn() }
    ctx.next = vi.fn()
    ctx.controller = (await import(modulePath)).default
  })

  it('announces an accepted change after the save', async function (ctx) {
    await ctx.controller.acceptChanges(ctx.req, ctx.res, ctx.next)
    expect(ctx.next).not.toHaveBeenCalled()
    expect(ctx.calls).to.deep.equal(['saved', 'announced'])
  })

  it('does not announce a change that was not saved', async function (ctx) {
    ctx.save.mockRejectedValue(new Error('not saved'))
    await ctx.controller.acceptChanges(ctx.req, ctx.res, ctx.next)
    expect(ctx.calls).to.deep.equal([])
    expect(ctx.next).toHaveBeenCalledOnce()
  })
})
