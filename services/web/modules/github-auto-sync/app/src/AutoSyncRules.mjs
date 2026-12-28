export function isDue({ commits, edits }, quietMs, now = Date.now()) {
  if (commits.length > 0) return true
  if (edits.length === 0) return false
  return now - Math.max(...edits.map(edit => edit.meta.end_ts)) >= quietMs
}

export function getPendingEdits(updates, lastSyncVersion) {
  return updates.filter(
    update =>
      update.toV > lastSyncVersion && update.meta.origin?.kind !== 'github'
  )
}

export function getCommitMessage(users) {
  const names = users.map(
    user =>
      [user.first_name, user.last_name].filter(Boolean).join(' ') ||
      user.email.split('@')[0]
  )
  return names.length > 0
    ? `Edits by ${names.join(', ')}`
    : 'Edits in the LaTeX editor'
}
