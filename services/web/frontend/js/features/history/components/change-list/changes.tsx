import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getProjectOpDoc } from '../../utils/history-details'
import { isInFolder } from '../../utils/paper-folder'
import { LoadedUpdate } from '../../services/types/update'
import OLButton from '@/shared/components/ol/ol-button'

const MAX_COLLAPSED_CHANGES = 5

type ChangesProps = {
  pathnames: LoadedUpdate['pathnames']
  projectOps: LoadedUpdate['project_ops']
  folder: string | null
}

function Changes({ pathnames, projectOps, folder }: ChangesProps) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)

  const changes = [
    ...pathnames.map(pathname => ({
      action: t('file_action_edited'),
      doc: pathname,
      paths: [pathname],
    })),
    ...projectOps.map(op => ({
      action:
        (op.rename && t('file_action_renamed')) ||
        (op.add && t('file_action_created')) ||
        (op.remove && t('file_action_deleted')),
      doc: getProjectOpDoc(op),
      paths: [
        op.rename?.pathname,
        op.rename?.newPathname,
        op.add?.pathname,
        op.remove?.pathname,
      ].filter(path => path !== undefined),
    })),
  ]
  const collapsed = changes
    .filter(({ paths }) => paths.some(path => isInFolder(path, folder)))
    .slice(0, MAX_COLLAPSED_CHANGES)

  return (
    <>
      <ol className="history-version-changes">
        {(expanded ? changes : collapsed).map(({ action, doc }, index) => (
          <li key={index}>
            <div
              className="history-version-change-action"
              data-testid="history-version-change-action"
            >
              {action}
            </div>
            <div
              className="history-version-change-doc"
              data-testid="history-version-change-doc"
              translate="no"
            >
              {doc}
            </div>
          </li>
        ))}
      </ol>
      {collapsed.length < changes.length && (
        <div className="history-version-changes-toggle">
          <OLButton
            variant="link"
            size="sm"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? t('show_fewer_files')
              : t('all_changed_files_count', { count: changes.length })}
          </OLButton>
        </div>
      )}
    </>
  )
}

export default Changes
