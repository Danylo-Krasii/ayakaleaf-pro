import { useTranslation } from 'react-i18next'
import { useHistoryContext } from '../../../context/history-context'
import { DiffMode } from '../../../context/types/history-context-value'

export default function ToolbarDiffMode() {
  const { t } = useTranslation()
  const { diffMode, setDiffMode } = useHistoryContext()
  const modes: { mode: DiffMode; label: string }[] = [
    { mode: 'file', label: t('file') },
    { mode: 'project', label: t('whole_paper') },
    { mode: 'pdf', label: t('pdf') },
  ]

  return (
    <fieldset className="toggle-switch history-diff-mode">
      <legend className="visually-hidden">{t('show_changes_in')}</legend>
      {modes.map(({ mode, label }) => (
        <span key={mode}>
          <input
            type="radio"
            name="history-diff-mode"
            checked={diffMode === mode}
            onChange={() => setDiffMode(mode)}
            className="toggle-switch-input"
            id={`history-diff-mode-${mode}`}
          />
          <label
            htmlFor={`history-diff-mode-${mode}`}
            className="toggle-switch-label"
          >
            <span>{label}</span>
          </label>
        </span>
      ))}
    </fieldset>
  )
}
