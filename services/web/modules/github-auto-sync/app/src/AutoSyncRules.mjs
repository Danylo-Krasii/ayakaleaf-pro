export function isQuiet({ edits }, quietMs, now = Date.now()) {
  return edits.every(edit => now - edit.meta.end_ts >= quietMs)
}

export function isDue({ commits, edits }, quietMs, now) {
  if (commits.length > 0) return true
  return edits.length > 0 && isQuiet({ edits }, quietMs, now)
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
