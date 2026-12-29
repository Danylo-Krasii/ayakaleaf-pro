import { useTranslation } from 'react-i18next'
import { LoadedUpdate } from '../../services/types/update'
import UserNameWithColoredBadge from './user-name-with-colored-badge'
import { getBackgroundColorForUserId } from '@/shared/utils/colors'

type MetadataUsersListProps = {
  currentUserId: string
} & Pick<LoadedUpdate['meta'], 'users' | 'origin'>

function MetadataUsersList({
  users,
  origin,
  currentUserId,
}: MetadataUsersListProps) {
  const { t } = useTranslation()
  const author = origin?.kind === 'git-commit' ? origin.author : undefined

  return (
    <ol
      className="history-version-metadata-users"
      data-testid="history-version-metadata-users"
    >
      {users.map((user, index) => (
        <li key={index}>
          <UserNameWithColoredBadge user={user} currentUserId={currentUserId} />
        </li>
      ))}
      {!users.length && (
        <li>
          <span
            className="history-version-user-badge-color"
            style={{ backgroundColor: getBackgroundColorForUserId(author) }}
          />
          {origin?.kind === 'history-resync' ||
          origin?.kind === 'history-migration'
            ? t('overleaf_history_system')
            : (author ?? t('anonymous'))}
        </li>
      )}
    </ol>
  )
}

export default MetadataUsersList
