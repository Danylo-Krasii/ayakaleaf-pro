import { StateEffect, StateField } from '@codemirror/state'
import {
  Decoration,
  DecorationSet,
  EditorView,
  lineNumbers,
  WidgetType,
} from '@codemirror/view'
import { FileHeader } from '../services/types/doc'

export const setFileHeadersEffect = StateEffect.define<FileHeader[]>()

class FileHeaderWidget extends WidgetType {
  constructor(readonly text: string) {
    super()
  }

  eq(other: FileHeaderWidget) {
    return other.text === this.text
  }

  toDOM() {
    const element = document.createElement('div')
    element.classList.add('ol-cm-file-header')
    element.textContent = this.text
    return element
  }
}

function createDecorations(headers: FileHeader[]) {
  return Decoration.set(
    headers.map(({ pathname, operation, from }) =>
      Decoration.widget({
        widget: new FileHeaderWidget(
          operation ? `${pathname} (${operation})` : pathname
        ),
        block: true,
        side: -1,
      }).range(from)
    )
  )
}

const fileHeadersField = StateField.define<{
  headers: FileHeader[]
  decorations: DecorationSet
}>({
  create() {
    return { headers: [], decorations: Decoration.none }
  },
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setFileHeadersEffect)) {
        return {
          headers: effect.value,
          decorations: createDecorations(effect.value),
        }
      }
    }
    return value
  },
  provide: field => [
    EditorView.decorations.from(field, value => value.decorations),
    EditorView.baseTheme({
      '.ol-cm-file-header': {
        padding: '4px 8px',
        backgroundColor: 'rgba(0, 0, 0, 0.08)',
        fontWeight: 'bold',
      },
    }),
  ],
})

export function fileHeaders() {
  return [
    fileHeadersField,
    lineNumbers({
      formatNumber(lineNumber, state) {
        if (lineNumber > state.doc.lines) return String(lineNumber)
        const { from } = state.doc.line(lineNumber)
        const header = state
          .field(fileHeadersField)
          .headers.findLast(header => header.from <= from)
        const firstLine = header ? state.doc.lineAt(header.from).number : 1
        return String(lineNumber - firstLine + 1)
      },
    }),
  ]
}
