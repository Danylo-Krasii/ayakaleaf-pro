import { describe, expect, it } from 'vitest'
import {
  getCommitMessage,
  getPendingEdits,
  isDue,
  isQuiet,
} from '../../../app/src/AutoSyncRules.mjs'

const edit = (toV, endTs, kind) => ({
  toV,
  meta: { end_ts: endTs, origin: kind && { kind } },
})

describe('AutoSyncRules', function () {
  it('syncs new commits at once, and edits after the quiet time', function () {
    const edits = [edit(5, 1000), edit(6, 4000)]
    expect(isDue({ commits: [{}], edits }, 5000, 4001)).to.equal(true)
    expect(isDue({ commits: [], edits }, 5000, 8999)).to.equal(false)
    expect(isDue({ commits: [], edits }, 5000, 9000)).to.equal(true)
    expect(isDue({ commits: [], edits: [] }, 0, 9000)).to.equal(false)
  })

  it('is quiet when nobody typed during the quiet time', function () {
    expect(isQuiet({ edits: [] }, 5000, 4001)).to.equal(true)
    expect(isQuiet({ edits: [edit(5, 1000)] }, 5000, 5999)).to.equal(false)
    expect(isQuiet({ edits: [edit(5, 1000)] }, 5000, 6000)).to.equal(true)
  })

  it('does not count text that came from GitHub as an edit', function () {
    const updates = [edit(9, 3, 'github'), edit(8, 2), edit(7, 1)]
    expect(getPendingEdits(updates, 7)).to.deep.equal([updates[1]])
  })

  it('names the people in the commit message', function () {
    expect(
      getCommitMessage([
        { first_name: 'Anna', last_name: 'Koval', email: 'a@example.com' },
        { email: 'petro@example.com' },
      ])
    ).to.equal('Edits by Anna Koval, petro')
    expect(getCommitMessage([])).to.equal('Edits in the LaTeX editor')
  })
})
