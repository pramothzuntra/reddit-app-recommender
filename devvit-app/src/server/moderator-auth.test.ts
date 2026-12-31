import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {runModeratorOnlyAction} from './moderator-auth.ts'

test('runs a moderator action after current subreddit permission succeeds', async () => {
  let checkedIdentity = ''
  const result = await runModeratorOnlyAction(
    {userId: 't2_mod', subredditName: 'example'},
    async (userId, subredditName) => {
      checkedIdentity = `${userId}:${subredditName}`
      return true
    },
    async () => 'diagnostic result',
  )

  assert.equal(checkedIdentity, 't2_mod:example')
  assert.deepEqual(result, {authorized: true, value: 'diagnostic result'})
})

test('denies a non-moderator without reading the secret', async () => {
  let secretReads = 0
  const result = await runModeratorOnlyAction(
    {userId: 't2_user', subredditName: 'example'},
    async () => false,
    async () => {
      secretReads++
      return 'test-only-secret'
    },
  )

  assert.deepEqual(result, {authorized: false})
  assert.equal(secretReads, 0)
})

test('denies missing user or subreddit identity before permission lookup', async () => {
  let permissionChecks = 0
  let actionRan = false
  const checkPermissions = async () => {
    permissionChecks++
    return true
  }
  const action = async () => {
    actionRan = true
    return 'should not run'
  }

  const noUser = await runModeratorOnlyAction(
    {userId: undefined, subredditName: 'example'},
    checkPermissions,
    action,
  )
  const noSubreddit = await runModeratorOnlyAction(
    {userId: 't2_mod', subredditName: undefined},
    checkPermissions,
    action,
  )

  assert.deepEqual(noUser, {authorized: false})
  assert.deepEqual(noSubreddit, {authorized: false})
  assert.equal(permissionChecks, 0)
  assert.equal(actionRan, false)
})

test('fails closed when moderator permission lookup fails', async () => {
  let actionRan = false
  const result = await runModeratorOnlyAction(
    {userId: 't2_mod', subredditName: 'example'},
    async () => {
      throw new Error('permission lookup unavailable')
    },
    async () => {
      actionRan = true
      return 'should not run'
    },
  )

  assert.deepEqual(result, {authorized: false})
  assert.equal(actionRan, false)
})

test('declares the diagnostic menu action as moderator-only', async () => {
  const manifest = JSON.parse(
    await readFile(new URL('../../devvit.json', import.meta.url), 'utf8'),
  ) as {
    menu?: {
      items?: Array<{
        endpoint?: string
        forUserType?: string
        location?: string
      }>
    }
  }
  const item = manifest.menu?.items?.find(
    candidate => candidate.endpoint === '/internal/menu/verify-backend-secret',
  )

  assert.equal(item?.forUserType, 'moderator')
  assert.equal(item?.location, 'subreddit')
})
