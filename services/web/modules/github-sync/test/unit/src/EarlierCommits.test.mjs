import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import core from 'overleaf-editor-core'

const module = '../../../app/src'
const web = '../../../../../app/src'

const blobHash = content =>
  createHash('sha1')
    .update(`blob ${Buffer.byteLength(content)}\0`)
    .update(content)
    .digest('hex')

describe('EarlierCommits', function () {
  let dir, day, buildChanges, blobs

  const git = (...args) =>
    execFileSync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        GIT_AUTHOR_NAME: 'Olena K.',
        GIT_AUTHOR_EMAIL: 'olena@example.com',
        GIT_COMMITTER_NAME: 'GitHub',
        GIT_COMMITTER_EMAIL: 'noreply@example.com',
        GIT_AUTHOR_DATE: `2026-12-${day}T10:00:00Z`,
        GIT_COMMITTER_DATE: `2026-12-${day}T12:00:00Z`,
      },
    }).trim()
  const write = (path, content) => {
    fs.mkdirSync(dirname(join(dir, path)), { recursive: true })
    fs.writeFileSync(join(dir, path), content)
  }
  const commit = message => {
    git('add', '--all')
    git('commit', '--quiet', '--message', message)
    day++
  }
  const build = () =>
    buildChanges(join(dir, '.git'), git('rev-parse', 'HEAD'), (hash, content) =>
      blobs.set(hash, content)
    )

  beforeEach(async function () {
    dir = fs.mkdtempSync(join(tmpdir(), 'earlier-commits-'))
    day = 10
    blobs = new Map()
    git('init', '--quiet', '--initial-branch=main')

    vi.doMock('@overleaf/settings', () => ({
      default: {
        maxUploadSize: 100_000,
        max_doc_length: 50_000,
        textExtensions: ['tex', 'sh'],
        editableFilenames: [],
        fileIgnorePattern: '**/{{.git}{,/**},.!(latexmkrc),*.{aux,log}}',
      },
    }))
    for (const path of [
      `${web}/models/Project.mjs`,
      `${web}/Features/DocumentUpdater/DocumentUpdaterHandler.mjs`,
      `${web}/Features/History/HistoryManager.mjs`,
      `${web}/Features/Project/ProjectEntityHandler.mjs`,
      `${web}/Features/Project/ProjectGetter.mjs`,
      `${module}/GitHubApiClient.mjs`,
    ]) {
      vi.doMock(path, () => ({ default: {}, Project: {} }))
    }
    ;({ buildChanges } = await import(`${module}/EarlierCommits.mjs`))
  })

  afterEach(function () {
    fs.rmSync(dir, { recursive: true })
  })

  it('makes one change of each commit, with its date, author and message', async function () {
    write('paper/main.tex', 'one\r\ntwo\r\n')
    write('paper/main.aux', 'not imported')
    commit('First text')
    write('paper/main.tex', 'one\r\nzwei\r\n')
    commit('Second text')
    write('paper/main.aux', 'still not imported')
    commit('No file of the project')

    const changes = await build()
    expect(changes).to.have.length(2)
    expect(changes[0]).to.deep.include({
      timestamp: '2026-12-10T12:00:00.000Z',
      operations: [
        { pathname: 'paper/main.tex', file: { hash: blobHash('one\ntwo\n') } },
      ],
    })
    expect(changes[1].origin).to.deep.include({
      kind: 'git-commit',
      author: 'Olena K.',
      message: 'Second text',
    })
    expect(blobs.get(blobHash('one\ntwo\n')).toString()).to.equal('one\ntwo\n')
  })

  it('gives the files of the last commit when the changes are applied', async function () {
    const long = 'A long text that git can recognise.\n'.repeat(20)
    write('paper/main.tex', long)
    write('paper/figures/a.png', Buffer.from([1, 0, 255]))
    write('notes.tex', 'removed later')
    write('large.png', Buffer.alloc(200_000, 1))
    commit('Start')
    git('mv', 'paper', 'draft')
    git('mv', 'draft/main.tex', 'draft/article.tex')
    write('draft/article.tex', long + 'One more line.\n')
    commit('Move the paper')
    git('checkout', '--quiet', '-b', 'side')
    write('draft/side.tex', 'from a branch')
    commit('On a branch')
    git('checkout', '--quiet', 'main')
    write('draft/figures/a.png', Buffer.from([2, 0, 255]))
    write('large.png', Buffer.from([3, 0, 255]))
    git('rm', '--quiet', 'notes.tex')
    commit('New figure')
    git('merge', '--quiet', '--no-ff', '--message', 'Merge the branch', 'side')

    const changes = await build()
    expect(changes.map(change => change.origin.message)).to.deep.equal([
      'Start',
      'Move the paper',
      'New figure',
      'Merge the branch',
    ])
    expect(changes[1].operations.map(({ newPathname }) => newPathname)).to.deep.equal(
      ['draft/figures/a.png', 'draft/article.tex', undefined]
    )

    const store = {
      getBlob: async hash =>
        new core.Blob(
          hash,
          blobs.get(hash).length,
          blobs.get(hash).includes(0) ? undefined : blobs.get(hash).length
        ),
      getString: async hash => blobs.get(hash).toString(),
    }
    const snapshot = core.Snapshot.fromRaw({ files: {} })
    for (const raw of changes) {
      const change = core.Change.mustFromRaw(raw)
      await change.loadFiles('lazy', store)
      change.applyTo(snapshot, { strict: true })
    }
    await snapshot.loadFiles('eager', store)
    const files = Object.fromEntries(
      snapshot.getFilePathnames().map(path => {
        const file = snapshot.getFile(path)
        return [path, file.getContent() ?? file.getHash()]
      })
    )
    expect(files).to.deep.equal({
      'draft/article.tex': long + 'One more line.\n',
      'draft/side.tex': 'from a branch',
      'draft/figures/a.png': blobHash(Buffer.from([2, 0, 255])),
      'large.png': blobHash(Buffer.from([3, 0, 255])),
    })
  })
})
