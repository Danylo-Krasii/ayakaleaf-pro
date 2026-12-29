import { expect } from 'chai'
import { filesInFolder } from '../../../../../frontend/js/features/history/utils/paper-folder'
import { FileDiff } from '../../../../../frontend/js/features/history/services/types/file'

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
const names = (folder: string | null) =>
  filesInFolder(files, folder).map(({ pathname }) => pathname)

describe('files in the folder of the paper', function () {
  it('keeps the files of the folder and the files that moved into it', function () {
    expect(names('paper/latex')).to.deep.equal([
      'paper/latex/main.tex',
      'notes.tex',
    ])
  })

  it('keeps all files without a folder', function () {
    expect(names(null)).to.have.length(4)
  })

  it('keeps all files of a version that had no such folder', function () {
    expect(names('thesis')).to.have.length(4)
  })
})
