export type ModeratorIdentity = {
  userId: string | undefined
  subredditName: string | undefined
}

export type ModeratorPermissionCheck = (
  userId: string,
  subredditName: string,
) => Promise<boolean>

export type AuthorizedActionResult<T> =
  | {authorized: false}
  | {authorized: true; value: T}

/** Run an action only after Devvit's request identity is confirmed as a moderator. */
export async function runModeratorOnlyAction<T>(
  identity: ModeratorIdentity,
  checkPermissions: ModeratorPermissionCheck,
  action: () => Promise<T>,
): Promise<AuthorizedActionResult<T>> {
  const {userId, subredditName} = identity
  if (!userId || !subredditName) return {authorized: false}

  let isModerator = false
  try {
    isModerator = await checkPermissions(userId, subredditName)
  } catch {
    return {authorized: false}
  }
  if (!isModerator) return {authorized: false}

  return {authorized: true, value: await action()}
}
