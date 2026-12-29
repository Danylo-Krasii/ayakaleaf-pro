import { expect } from 'chai'
import {
  followRenames,
  isInFolders,
  isPaperFile,
  listFolders,
  listParents,
  selectFiles,
  selectUpdates,
} from '../../../../../frontend/js/features/history/utils/paper-folder'
import { FileDiff } from '../../../../../frontend/js/features/history/services/types/file'
import {
  LoadedUpdate,
  ProjectOp,
} from '../../../../../frontend/js/features/history/services/types/update'
import { Folder } from '../../../../../types/folder'

const folder = (name: string, ...folders: Folder[]): Folder => ({
  _id: name,
  name,
  docs: [],
  fileRefs: [],
  folders,
})

const update = (
  day: number,
  pathnames: string[],
  ops: Omit<ProjectOp, 'atV'>[] = [],
  labels: string[] = []
) => {
  const time = Date.UTC(2026, 11, day, 12)
  return {
    fromV: day,
    toV: day + 1,
    meta: { users: [], start_ts: time, end_ts: time },
    labels,
    pathnames,
    project_ops: ops.map(op => ({ ...op, atV: day })),
  } as unknown as LoadedUpdate
}

const rename = (pathname: string, newPathname: string) => ({
  rename: { pathname, newPathname },
})

describe('folder of the history', function () {
  it('lists all folders of the project', function () {
    const root = folder(
      'rootFolder',
      folder('src'),
      folder('paper', folder('latex', folder('figures')))
    )
    expect(listFolders(root)).to.deep.equal([
      'paper',
      'paper/latex',
      'paper/latex/figures',
      'src',
    ])
  })

  it('lists the folders above a folder', function () {
    expect(listParents('paper/latex/figures')).to.deep.equal([
      'paper',
      'paper/latex',
    ])
    expect(listParents('src')).to.deep.equal([])
    expect(listParents('')).to.deep.equal([])
  })

  describe('files', function () {
    const files: FileDiff[] = [
      { pathname: 'uv.lock', editable: true, operation: 'added' },
      { pathname: 'paper/latex-old/main.tex', editable: true },
      { pathname: 'paper/latex/main.tex', operation: 'edited' },
      {
        pathname: 'notes.tex',
        newPathname: 'paper/latex/notes.tex',
        editable: true,
        operation: 'renamed',
      },
    ]
    const names = (...folders: string[]) =>
      selectFiles(files, path => isInFolders(path, folders)).map(
        ({ pathname }) => pathname
      )

    it('keeps the files of the folder and the files that moved into it', function () {
      expect(names('paper/latex')).to.deep.equal([
        'paper/latex/main.tex',
        'notes.tex',
      ])
    })

    it('keeps all files for the whole project', function () {
      expect(names('')).to.have.length(4)
    })

    it('keeps all files of a version that had no such folder', function () {
      expect(names('thesis')).to.have.length(4)
    })
  })

  it('knows the files that a paper is made of', function () {
    const isPaper = (path: string) => isPaperFile(path, 'paper/main.tex')
    expect(
      [
        'paper/main.tex',
        'paper/references.bib',
        'paper/figures/Cube.PNG',
        'paper/figures/main-view.pdf',
      ].filter(isPaper)
    ).to.have.length(4)
    expect(
      [
        'paper/structure-variants.md',
        'paper/main.pdf',
        'paper/build.sh',
        'paper/Makefile',
      ].filter(isPaper)
    ).to.deep.equal([])
  })

  it('follows the folder through its old names', function () {
    const updates = [
      update(4, [], [rename('paper/draft/a.tex', 'paper/latex/a.tex')]),
      update(3, ['src/main.py'], [rename('src/a.py', 'src/b.py')]),
      update(2, [], [rename('text/figures/b.png', 'paper/draft/figures/b.png')]),
      update(1, [], [rename('main.tex', 'text/main.tex')]),
    ]
    expect(followRenames('paper/latex', updates.slice(0, 3))).to.deep.equal([
      'paper/latex',
      'paper/draft',
      'text',
    ])
    expect(followRenames('paper/latex', updates)).to.include('')
    expect(followRenames('src', updates)).to.deep.equal(['src'])
  })

  it('keeps the versions of the folder and marks the first one of a day', function () {
    const updates = [
      update(3, ['src/main.py']),
      update(3, ['paper/main.tex']),
      update(3, [], [{ add: { pathname: 'paper/new.tex' } }]),
      update(2, ['src/main.py'], [], ['a label']),
      update(1, ['src/main.py']),
    ]
    const shown = selectUpdates(updates, path => isInFolders(path, ['paper']))
    expect(shown.map(({ fromV, meta }) => [fromV, meta.first_in_day])).to.deep.equal(
      [
        [3, true],
        [3, undefined],
        [2, true],
      ]
    )
    expect(selectUpdates(updates, () => true)).to.have.length(5)
  })
})
