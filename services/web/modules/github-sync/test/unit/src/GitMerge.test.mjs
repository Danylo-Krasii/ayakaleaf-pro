import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const module = '../../../app/src'
const core = '../../../../../app/src'
const projectId = '6b3252102c6830a9900d1139'

const blobSha = text =>
  createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex')
const without = (files, path) =>
  Object.fromEntries(Object.entries(files).filter(([name]) => name !== path))
const toTree = files => JSON.stringify(Object.entries(files).sort())

function createGitHub({ GitConflictError, NotFoundError }) {
  const commits = {}
  const blobs = {}
  const branches = {}
  const commit = (files, parents = []) => {
    const sha = `commit${Object.keys(commits).length}`
    commits[sha] = { files, parents }
    for (const text of Object.values(files)) blobs[blobSha(text)] = text
    return sha
  }
  const history = sha => [sha, ...commits[sha].parents.flatMap(history)]
  const mergeFile = (base, ours, theirs) => {
    if (ours === theirs || theirs === base) return ours
    if (ours === base) return theirs
    throw new GitConflictError()
  }
  const github = {
    branches,
    history: branch => history(branches[branch]),
    files: branch => commits[branches[branch]].files,
    push: files => {
      branches.main = commit(files, branches.main ? [branches.main] : [])
    },
    temporaryBranches: () => Object.keys(branches).filter(name => name !== 'main'),
    mergeError: null,
    onDownload: null,
  }
  github.api = {
    maxConcurrency: 5,
    getBranchHead: async (token, repo, branch) => {
      if (!branches[branch]) throw new NotFoundError('Not found', { status: 404 })
      return branches[branch]
    },
    listBlobsAtCommit: async (token, repo, sha) =>
      Object.entries(commits[sha].files).map(([path, text]) => ({ path, sha: blobSha(text) })),
    getBlobStream: async (token, repo, sha, path) => {
      const onDownload = github.onDownload
      github.onDownload = null
      onDownload?.()
      return commits[sha].files[path]
    },
    uploadBlob: async (token, repo, base64) => {
      const text = Buffer.from(base64, 'base64').toString()
      blobs[blobSha(text)] = text
      return blobSha(text)
    },
    getCommitTree: async (token, repo, sha) => toTree(commits[sha].files),
    createTree: async (token, repo, entries, base = '[]') => {
      const files = Object.fromEntries(JSON.parse(base))
      for (const { path, sha } of entries) {
        if (sha) files[path] = blobs[sha]
        else delete files[path]
      }
      return toTree(files)
    },
    createCommit: async (token, repo, { tree, parents }) =>
      commit(Object.fromEntries(JSON.parse(tree)), parents),
    createRepo: async () => ({ full_name: 'owner/new', default_branch: 'main' }),
    createBranch: async (token, repo, branch, sha) => {
      branches[branch] = sha
    },
    updateBranch: async (token, repo, branch, sha) => {
      branches[branch] = sha
    },
    deleteBranch: async (token, repo, branch) => {
      delete branches[branch]
    },
    isBranchMerged: async () => false,
    mergeBranch: async (token, repo, base, head) => {
      if (github.mergeError) throw github.mergeError
      const known = history(branches[head])
      const root = commits[history(branches[base]).find(sha => known.includes(sha))].files
      const [ours, theirs] = [github.files(base), github.files(head)]
      const merged = {}
      for (const path of Object.keys({ ...root, ...ours, ...theirs })) {
        const text = mergeFile(root[path], ours[path], theirs[path])
        if (text !== undefined) merged[path] = text
      }
      branches[base] = commit(merged, [branches[base], branches[head]])
      return branches[base]
    },
  }
  return github
}

function createEditor(files) {
  const editor = {
    versions: [files],
    updates: [],
    docs: Object.fromEntries(Object.entries(files).map(([path, text]) => [path, { text, v: 1 }])),
    queue: [],
  }
  const latest = () => editor.versions.at(-1)
  editor.save = (files, kind) => {
    editor.versions.push(files)
    const toV = editor.versions.length - 1
    editor.updates.unshift({ fromV: toV - 1, toV, meta: { origin: kind && { kind } } })
  }
  editor.type = (path, text, kind) => {
    editor.docs[path] = { text, v: (editor.docs[path]?.v ?? 0) + 1 }
    editor.save({ ...latest(), [path]: text }, kind)
  }
  editor.remove = path => {
    delete editor.docs[path]
    editor.save(without(latest(), path), 'github')
  }
  editor.applyQueue = () => {
    for (const { doc, op } of editor.queue.splice(0)) {
      const text = op.reduce(
        (text, { i = '', d = '', p }) => text.slice(0, p) + i + text.slice(p + d.length),
        editor.docs[doc].text
      )
      editor.type(doc, text, 'github')
    }
  }
  return editor
}

describe('GitHub sync', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    const errors = await import(`${module}/GitSyncErrors.mjs`)
    ctx.PermissionDeniedError = errors.PermissionDeniedError
    ctx.start = files => {
      ctx.github = createGitHub(errors)
      ctx.github.push(files)
      ctx.editor = createEditor(files)
      ctx.state = {
        projectId,
        repoFullName: 'owner/paper',
        defaultBranchName: 'main',
        mergeStatus: 'clean',
        lastSyncCommit: ctx.github.branches.main,
        lastSyncVersion: 0,
      }
    }
    const { default: Errors } = await import(`${core}/Features/Errors/Errors.js`)
    const entities = () => ({
      docs: Object.keys(ctx.editor.docs).map(path => ({ path: `/${path}`, doc: { _id: path } })),
      files: [],
      folders: [{ path: '/' }],
    })
    const mock = (path, exports) => vi.doMock(path, () => exports)
    mock(`${module}/GitHubApiClient.mjs`, {
      default: new Proxy({}, { get: (_, name) => ctx.github.api[name] }),
    })
    mock(`${module}/TokenManager.mjs`, { default: { getUserToken: async () => 'token' } })
    mock(`${module}/SyncStateManager.mjs`, {
      default: {
        getProjectState: async () => ctx.state && { ...ctx.state },
        updateProjectState: async (id, change) => Object.assign(ctx.state, change),
        createProjectState: async (id, state) => (ctx.state = state),
      },
    })
    mock(`${module}/HistoryManager.mjs`, {
      default: {
        latestVersion: async () => ctx.editor.versions.length - 1,
        getUpdates: async () => ctx.editor.updates,
        getProjectSnapshot: async (id, version) =>
          Object.fromEntries(
            Object.entries(ctx.editor.versions[version]).map(([path, content]) => [path, { data: { content } }])
          ),
        getPathsAtVersion: async (id, version) => ({ paths: Object.keys(ctx.editor.versions[version]) }),
        getProjectFileBuffer: async (id, version, path) =>
          Buffer.from(ctx.editor.versions[version][path]).toString('base64'),
        getProjectFileTreeDiff: async (id, from, to) => {
          const [before, after] = [ctx.editor.versions[from], ctx.editor.versions[to]]
          return Object.keys({ ...before, ...after }).map(pathname => ({
            pathname,
            operation:
              before[pathname] === after[pathname]
                ? undefined
                : before[pathname] === undefined
                  ? 'added'
                  : after[pathname] === undefined
                    ? 'removed'
                    : 'edited',
          }))
        },
      },
    })
    mock(`${core}/infrastructure/LockManager.mjs`, {
      default: { withTimeout: () => ({ promises: { runWithLock: (name, id, run) => run() } }) },
    })
    mock(`${core}/infrastructure/FileWriter.mjs`, {
      SizeLimitedStream: class {},
      default: {
        promises: {
          writeStreamToDisk: async (id, text) => {
            const path = join(tmpdir(), randomUUID())
            await writeFile(path, text)
            return path
          },
        },
      },
    })
    mock(`${core}/Features/Project/ProjectGetter.mjs`, {
      default: { promises: { getProject: async () => ({ owner_ref: 'owner' }) } },
    })
    mock(`${core}/Features/Project/ProjectEntityHandler.mjs`, {
      default: {
        getAllEntitiesFromProject: entities,
        promises: { getAllEntities: async () => entities() },
      },
    })
    mock(`${core}/Features/Editor/EditorController.mjs`, {
      default: {
        promises: {
          deleteEntityWithPath: async (id, path) => {
            if (!ctx.editor.docs[path.slice(1)]) throw new Errors.NotFoundError()
            ctx.editor.remove(path.slice(1))
          },
        },
      },
    })
    mock(`${core}/Features/ThirdPartyDataStore/UpdateMerger.mjs`, {
      default: {
        promises: {
          _mergeUpdate: async (userId, id, path, fsPath, source) =>
            ctx.editor.type(path.slice(1), await readFile(fsPath, 'utf8'), source),
        },
      },
    })
    mock(`${core}/Features/DocumentUpdater/DocumentUpdaterHandler.mjs`, {
      default: {
        promises: {
          flushProjectToMongo: async () => {},
          flushDocToMongo: async () => ctx.editor.applyQueue(),
        },
      },
    })
    mock(`${core}/Features/Uploads/ProjectUploadManager.mjs`, { default: {} })
    mock(`${core}/Features/User/UserGetter.mjs`, { default: {} })
    mock('@overleaf/fetch-utils', {
      fetchJson: async url => {
        const doc = ctx.editor.docs[/\/doc\/([^?]+)/.exec(url)[1]]
        return { lines: doc.text.split('\n'), version: doc.v, type: 'sharejs-text-ot' }
      },
    })
    mock('@overleaf/redis-wrapper', {
      default: {
        createClient: () => ({
          rpush: async (key, value) => {
            if (key.startsWith('PendingProjectUpdates')) ctx.editor.queue.push(JSON.parse(value))
            else ctx.editor.queue = []
          },
        }),
      },
    })
    const { doGitMerge } = await import(`${module}/GitMerge.mjs`)
    ctx.sync = ({ isAutomatic } = {}) =>
      doGitMerge('owner', projectId, 'message', ctx.state.mergeStatus === 'conflict', isAutomatic)
  })

  it('pulls a commit and pushes typed text', async function (ctx) {
    ctx.start({ 'main.tex': 'a\nb\n', 'intro.tex': 'x\n' })
    ctx.github.push({ 'main.tex': 'a2\nb\n', 'intro.tex': 'x\n' })
    await ctx.sync()
    expect(ctx.editor.docs['main.tex'].text).to.equal('a2\nb\n')
    ctx.editor.type('intro.tex', 'x typed\n')
    await ctx.sync()
    expect(ctx.github.files('main')).to.deep.equal({ 'main.tex': 'a2\nb\n', 'intro.tex': 'x typed\n' })
    const commits = ctx.github.history('main').length
    await ctx.sync()
    expect(ctx.github.history('main')).to.have.length(commits)
  })

  it('keeps the text that a person types in the same file during a pull', async function (ctx) {
    ctx.start({ 'main.tex': 'a\nb\n' })
    ctx.github.push({ 'main.tex': 'a2\nb\n' })
    ctx.github.onDownload = () => ctx.editor.type('main.tex', 'a\nb typed\n')
    await ctx.sync()
    expect(ctx.editor.docs['main.tex'].text).to.equal('a2\nb typed\n')
    await ctx.sync()
    expect(ctx.github.files('main')).to.deep.equal({ 'main.tex': 'a2\nb typed\n' })
  })

  it('keeps a file that a person changes while GitHub deletes it', async function (ctx) {
    ctx.start({ 'main.tex': 'a\n', 'old.tex': 'old\n', 'unused.tex': 'unused\n' })
    ctx.github.push({ 'main.tex': 'a2\n' })
    ctx.github.onDownload = () => ctx.editor.type('old.tex', 'old and new\n')
    await ctx.sync()
    expect(Object.keys(ctx.editor.docs)).to.deep.equal(['main.tex', 'old.tex'])
    await ctx.sync()
    expect(ctx.github.files('main')).to.deep.equal({ 'main.tex': 'a2\n', 'old.tex': 'old and new\n' })
  })

  it('keeps both texts of a file that both sides create', async function (ctx) {
    ctx.start({ 'main.tex': 'a\n' })
    ctx.github.push({ 'main.tex': 'a\n', 'new.tex': 'from GitHub\n', 'same.tex': 'same\n' })
    ctx.github.onDownload = () => {
      ctx.editor.type('new.tex', 'typed\n')
      ctx.editor.type('same.tex', 'same\n')
    }
    await ctx.sync()
    expect(ctx.editor.docs['new.tex'].text).to.include('typed\n').and.to.include('from GitHub\n')
    expect(ctx.editor.docs['same.tex'].text).to.equal('same\n')
  })

  it('pulls a file with a character that a document cannot hold', async function (ctx) {
    ctx.start({ 'refs.bib': 'title\n', 'zz.tex': 'old\n' })
    ctx.github.push({ 'refs.bib': 'the \u{1D6FC} phase\n', 'zz.tex': 'new\n' })
    await ctx.sync()
    expect(ctx.editor.versions.at(-1)).to.deep.equal({ 'refs.bib': 'the \u{1D6FC} phase\n', 'zz.tex': 'new\n' })
    expect(ctx.state.lastSyncCommit).to.equal(ctx.github.branches.main)
  })

  it('leaves no branch behind when GitHub refuses the merge', async function (ctx) {
    ctx.start({ 'a.tex': 'a\n', 'b.tex': 'b\n' })
    ctx.github.push({ 'a.tex': 'a2\n', 'b.tex': 'b\n' })
    ctx.editor.type('b.tex', 'b typed\n')
    ctx.github.mergeError = new ctx.PermissionDeniedError('Permission denied', { status: 403 })
    await expect(ctx.sync()).to.be.rejectedWith('Permission denied')
    expect(ctx.github.temporaryBranches()).to.deep.equal([])
    ctx.github.mergeError = null
    await ctx.sync()
    expect(ctx.github.files('main')).to.deep.equal({ 'a.tex': 'a2\n', 'b.tex': 'b typed\n' })
    expect(ctx.editor.docs['a.tex'].text).to.equal('a2\n')
  })

  it('repairs a deleted conflict branch only after a click', async function (ctx) {
    ctx.start({ 'a.tex': 'a\n' })
    ctx.github.push({ 'a.tex': 'GitHub\n' })
    ctx.editor.type('a.tex', 'typed\n')
    expect(await ctx.sync()).to.include({ mergeStatus: 'conflict' })
    delete ctx.github.branches[ctx.github.temporaryBranches()[0]]
    const before = ctx.github.branches.main

    expect(await ctx.sync({ isAutomatic: true })).to.include({ mergeStatus: 'conflict' })
    expect(ctx.github.branches).to.deep.equal({ main: before })

    expect(await ctx.sync()).to.include({ mergeStatus: 'conflict' })
    expect(ctx.github.files(ctx.github.temporaryBranches()[0])).to.deep.equal({ 'a.tex': 'typed\n' })
  })

  it('never sends .github/ to GitHub and never deletes it in the project', async function (ctx) {
    ctx.start({ 'main.tex': 'a\n' })
    ctx.editor.type('.github/workflows/x.yml', 'on: push\n')
    ctx.editor.type('main.tex', 'a typed\n')
    await ctx.sync()
    expect(ctx.github.files('main')).to.deep.equal({ 'main.tex': 'a typed\n' })
    ctx.github.push({ 'main.tex': 'a2\n' })
    await ctx.sync()
    expect(ctx.editor.versions.at(-1)).to.deep.equal({ 'main.tex': 'a2\n', '.github/workflows/x.yml': 'on: push\n' })

    ctx.state = null
    const { default: GitHubSyncHandler } = await import(`${module}/GitHubSyncHandler.mjs`)
    await GitHubSyncHandler.exportProject('owner', projectId, { name: 'new' })
    expect(ctx.github.files('main')).to.deep.equal({ 'main.tex': 'a2\n' })
  })
})
