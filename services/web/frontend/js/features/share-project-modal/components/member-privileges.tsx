import { ProjectMember } from '@/shared/context/types/project-metadata'
import { useTranslation } from 'react-i18next'

export type MemberRole = ProjectMember['privileges'] | 'admin'

export function memberRole(member: ProjectMember): MemberRole {
  return member.projectAdmin ? 'admin' : member.privileges
}

export default function MemberPrivileges({
  privileges,
}: {
  privileges: MemberRole
}) {
  const { t } = useTranslation()

  switch (privileges) {
    case 'admin':
      return t('admin_role')

    case 'readAndWrite':
      return t('editor')

    case 'readOnly':
      return t('viewer')

    case 'review':
      return t('reviewer')

    default:
      return null
  }
}
