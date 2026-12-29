import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = '../../../../../app/src/Features'
const projectId = '507f1f77bcf86cd799439011'
const userId = '507f191e810c19729de860ea'
const paper = text => `\\documentclass{article}${text}`

describe('HistoryPdfManager', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    ctx.snapshots = {
      1: {
        files: {
          'main.tex': { content: paper('old') },
          'gone.tex': { content: 'gone' },
          'figure.png': { hash: 'a'.repeat(40), byteLength: 3 },
        },
      },
      9: {
        files: {
          'main.tex': { content: paper('new other') },
          'new.tex': { content: 'new' },
          'figure.png': { hash: 'b'.repeat(40), byteLength: 3 },
        },
      },
    }
    ctx.fetchJson = vi.fn(async url =>
      url.pathname.endsWith('/filetree/diff')
        ? {
            diff: [
              { pathname: 'main.tex', operation: 'edited' },
              { pathname: 'gone.tex', operation: 'removed' },
              { pathname: 'new.tex', operation: 'added' },
              { pathname: 'figure.png', operation: 'added' },
            ],
          }
        : {
            diff: [
              { u: '\\documentclass{article}' },
              { d: 'old' },
              { i: 'new' },
              { u: ' other' },
            ],
          }
    )
    ctx.results = [
      {
        status: 'success',
        buildId: 'build',
        outputFiles: [{ path: 'output.pdf' }],
      },
    ]
    ctx.sendExternalRequest = vi.fn(async id => {
      const { outputFiles, ...result } = ctx.results.shift()
      return {
        ...result,
        outputFiles: outputFiles?.map(file => ({
          ...file,
          url: `/project/${id}/build/build/output/${file.path}`,
        })),
      }
    })
    ctx.stopCompile = vi.fn(async () => {})
    vi.doMock('node:timers/promises', () => ({ setTimeout: async () => {} }))
    vi.doMock('@overleaf/fetch-utils', () => ({ fetchJson: ctx.fetchJson }))
    vi.doMock('@overleaf/settings', () => ({
      default: {
        apis: { project_history: { url: 'http://history' } },
        safeCompilers: ['pdflatex', 'xelatex'],
        defaultLatexCompiler: 'pdflatex',
      },
    }))
    vi.doMock(`${core}/Compile/ClsiManager.mjs`, () => ({
      default: {
        promises: {
          sendExternalRequest: ctx.sendExternalRequest,
          stopCompile: ctx.stopCompile,
        },
      },
    }))
    vi.doMock(`${core}/Compile/CompileManager.mjs`, () => ({
      default: {
        promises: { getProjectCompileLimits: async () => ({ timeout: 60 }) },
      },
    }))
    vi.doMock(`${core}/History/HistoryManager.mjs`, () => ({
      default: {
        getFilestoreBlobURL: (historyId, hash) => `blob/${historyId}/${hash}`,
        promises: {
          getContentAtVersion: async (id, version) => ctx.snapshots[version],
        },
      },
    }))
    vi.doMock(`${core}/Project/ProjectEntityHandler.mjs`, () => ({
      default: {
        promises: {
          getDocPathByProjectIdAndDocId: async () => '/renamed-later.tex',
        },
      },
    }))
    vi.doMock(`${core}/Project/ProjectGetter.mjs`, () => ({
      default: {
        promises: {
          getProject: async () => ({
            compiler: 'xelatex',
            overleaf: { history: { id: 'history-id' } },
          }),
        },
      },
    }))
    ctx.manager = (await import('../../../app/src/HistoryPdfManager.mjs')).default
    ctx.signal = new AbortController().signal
    ctx.sentFiles = () =>
      Object.fromEntries(
        ctx.sendExternalRequest.mock.calls[0][1].compile.resources.map(
          ({ path, content, url }) => [path, content ?? url]
        )
      )
  })

  it('compiles both versions in one folder apart from the editor', async function (ctx) {
    ctx.results.push(ctx.results[0])
    const query = { from: 1, to: 9 }
    const { pdfFile } = await ctx.manager.compileVersion(
      projectId,
      userId,
      'before',
      query,
      ctx.signal
    )
    expect(pdfFile.url).toMatch(
      new RegExp(`^/project/${projectId}/user/[0-9a-f]{24}/build/build/output/output.pdf$`)
    )
    expect(pdfFile.url).not.toContain(userId)
    expect(ctx.sentFiles()).toEqual({
      'main.tex': paper('old'),
      'gone.tex': 'gone',
      'figure.png': `blob/history-id/${'a'.repeat(40)}`,
    })
    await ctx.manager.compileVersion(
      projectId,
      userId,
      'after',
      query,
      ctx.signal
    )
    const [[beforeId, { compile }], [afterId]] =
      ctx.sendExternalRequest.mock.calls
    expect(compile.rootResourcePath).toBe('main.tex')
    expect(compile.options.compiler).toBe('xelatex')
    expect(beforeId).toBe(afterId)
    expect(beforeId).toMatch(new RegExp(`^${projectId}-[0-9a-f]{24}$`))
  })

  it('takes only the ticked changes back', async function (ctx) {
    await ctx.manager.compileVersion(
      projectId,
      userId,
      'before',
      { from: 1, to: 9, only: '1-2,8-9' },
      ctx.signal
    )
    expect(ctx.sentFiles()).toEqual({
      'main.tex': paper('old other'),
      'gone.tex': 'gone',
      'figure.png': `blob/history-id/${'a'.repeat(40)}`,
    })
  })

  it('waits while an earlier compile still runs', async function (ctx) {
    ctx.results.unshift({ status: 'compile-in-progress' })
    const { status } = await ctx.manager.compileVersion(
      projectId,
      userId,
      'after',
      { from: 1, to: 9 },
      ctx.signal
    )
    expect(status).toBe('success')
    expect(ctx.sendExternalRequest).toHaveBeenCalledTimes(2)
  })

  it('stops the compile when the reader leaves', async function (ctx) {
    const abortController = new AbortController()
    ctx.sendExternalRequest.mockImplementation(async () => {
      abortController.abort()
      return { status: 'terminated', outputFiles: [] }
    })
    const { status, pdfFile } = await ctx.manager.compileVersion(
      projectId,
      userId,
      'after',
      { from: 1, to: 9 },
      abortController.signal
    )
    expect(ctx.stopCompile).toHaveBeenCalledOnce()
    expect(status).toBe('terminated')
    expect(pdfFile).toBeUndefined()
  })

  it('reports a version without a main file', async function (ctx) {
    ctx.snapshots[1].files['main.tex'].content = '% \\documentclass{article}'
    expect(
      await ctx.manager.compileVersion(
        projectId,
        userId,
        'before',
        { from: 1, to: 9 },
        ctx.signal
      )
    ).toEqual({ status: 'no-main-file' })
    expect(ctx.sendExternalRequest).not.toHaveBeenCalled()
  })
})
