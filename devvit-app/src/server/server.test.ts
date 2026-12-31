import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, test} from 'node:test'
import {reddit, redis, settings} from '@devvit/web/server'
import {Endpoint, type ErrorRsp} from '../shared/api.ts'
import {onReq} from './server.ts'

let server: Server
let serverURL: string
const redisValues = new Set<string>()
const redisDel = redis.del.bind(redis)
const redisSet = redis.set.bind(redis)
const redisMGet = redis.mGet.bind(redis)

before(async () => {
  redis.del = async key => {
    redisValues.delete(key)
  }
  redis.set = async (key, _value, options) => {
    if (options?.nx && redisValues.has(key)) return null as unknown as string
    redisValues.add(key)
    return 'OK'
  }
  redis.mGet = async keys =>
    keys.map(key => (redisValues.has(key) ? '1' : null))

  server = createServer(async (req, rsp) => {
    await onReq(req, rsp)
  })
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const info = server.address() as AddressInfo
  serverURL = `http://127.0.0.1:${info.port}`
})

after(async () => {
  redis.del = redisDel
  redis.set = redisSet
  redis.mGet = redisMGet
  if (!server.listening) return
  await new Promise<void>((resolve, reject) => {
    server.close(err => (err ? reject(err) : resolve()))
  })
})

beforeEach(() => redisValues.clear())

test('app install does not create an automatic reply', async () => {
  const originalSubmitComment = reddit.submitComment
  let submitted = false
  reddit.submitComment = async () => {
    submitted = true
    throw new Error('unexpected comment submission')
  }

  try {
    const rsp = await fetch(`${serverURL}/${Endpoint.OnAppInstall}`, {
      method: 'POST',
    })
    assert.equal(rsp.status, 200)
    assert.deepEqual(await rsp.json(), {})
    assert.equal(submitted, false)
  } finally {
    reddit.submitComment = originalSubmitComment
  }
})

test('404', async () => {
  const rsp = await fetch(serverURL)
  assert.equal(rsp.status, 404)
  assert.deepEqual<ErrorRsp>(await rsp.json(), {
    error: 'not found',
    status: 404,
  })
})

test('does not expose a settings mutation endpoint to ordinary requests', async () => {
  const rsp = await fetch(`${serverURL}/internal/settings`, {
    body: JSON.stringify({recommendationsEnabled: true, dailyCap: 100}),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })
  assert.equal(rsp.status, 404)
  assert.deepEqual<ErrorRsp>(await rsp.json(), {
    error: 'not found',
    status: 404,
  })
})

test('post deletion clears only the matching idempotency key', async () => {
  const key = 'recommendation:handled:t3_deleted'
  redisValues.add(key)
  const rsp = await fetch(`${serverURL}/${Endpoint.OnPostDelete}`, {
    body: JSON.stringify({type: 'PostDelete', postId: 't3_deleted'}),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })
  assert.equal(rsp.status, 200)
  assert.deepEqual(await rsp.json(), {})
  assert.equal(redisValues.has(key), false)
})

test('skips bot-owned post events without contacting the backend or replying', async () => {
  const key = 'recommendation:handled:t3_bot_post'
  const originalSubmitComment = reddit.submitComment
  let submitted = false
  reddit.submitComment = async () => {
    submitted = true
    throw new Error('unexpected comment submission')
  }
  try {
    const rsp = await fetch(`${serverURL}/${Endpoint.OnPostCreate}`, {
      body: JSON.stringify({
        type: 'PostCreate',
        author: {accountType: 3},
        post: {
          id: 't3_bot_post',
          title: 'A recommendation request',
          selftext: 'Please recommend an app.',
        },
      }),
      headers: {'Content-Type': 'application/json'},
      method: 'POST',
    })
    assert.equal(rsp.status, 200)
    assert.equal(redisValues.has(key), false)
    assert.equal(submitted, false)
  } finally {
    reddit.submitComment = originalSubmitComment
  }
})

test('does not skip a moderator-owned post as bot-owned', async () => {
  const originalInfo = console.info
  const originalSettingsGet = settings.get.bind(settings)
  const messages: string[] = []
  console.info = message => messages.push(String(message))
  settings.get = (async (key: string) =>
    key === 'recommendationsEnabled' ? false : undefined) as typeof settings.get
  try {
    const rsp = await fetch(`${serverURL}/${Endpoint.OnPostCreate}`, {
      body: JSON.stringify({
        type: 'PostCreate',
        author: {accountType: 1},
        post: {
          id: 't3_moderator_post',
          title: 'A recommendation request',
          selftext: 'Please recommend an app.',
        },
      }),
      headers: {'Content-Type': 'application/json'},
      method: 'POST',
    })
    assert.equal(rsp.status, 200)
    assert.ok(
      messages.some(message => message.includes('"outcome":"disabled"')),
    )
    assert.equal(
      messages.some(message => message.includes('skipped_bot_owned')),
      false,
    )
  } finally {
    console.info = originalInfo
    settings.get = originalSettingsGet
  }
})

test('skips NSFW, deleted and removed posts before claiming or replying', async () => {
  const originalSubmitComment = reddit.submitComment
  let submitted = false
  reddit.submitComment = async () => {
    submitted = true
    throw new Error('unexpected comment submission')
  }
  try {
    for (const flags of [
      {nsfw: true},
      {deleted: true},
      {spam: true},
      {removed: true},
    ]) {
      const id = `t3_skip_${Object.keys(flags)[0]}`
      const rsp = await fetch(`${serverURL}/${Endpoint.OnPostCreate}`, {
        body: JSON.stringify({
          type: 'PostCreate',
          post: {
            id,
            title: 'A recommendation request',
            selftext: 'Please recommend an app.',
            ...flags,
          },
        }),
        headers: {'Content-Type': 'application/json'},
        method: 'POST',
      })
      assert.equal(rsp.status, 200)
      assert.equal(redisValues.has(`recommendation:handled:${id}`), false)
    }
    assert.equal(submitted, false)
  } finally {
    reddit.submitComment = originalSubmitComment
  }
})

test('rejects malformed post-delete events without exposing details', async () => {
  const originalError = console.error
  console.error = () => undefined
  try {
    const rsp = await fetch(`${serverURL}/${Endpoint.OnPostDelete}`, {
      body: JSON.stringify({type: 'PostDelete', postId: 'not-a-post'}),
      headers: {'Content-Type': 'application/json'},
      method: 'POST',
    })
    assert.equal(rsp.status, 500)
    assert.deepEqual<ErrorRsp>(await rsp.json(), {
      error: 'server error',
      status: 500,
    })
  } finally {
    console.error = originalError
  }
})

test('rejects malformed post-create events without exposing error details', async () => {
  const originalError = console.error
  console.error = () => undefined
  try {
    const rsp = await fetch(`${serverURL}/${Endpoint.OnPostCreate}`, {
      body: JSON.stringify({type: 'PostCreate', post: {id: 't3_example'}}),
      headers: {'Content-Type': 'application/json'},
      method: 'POST',
    })
    assert.equal(rsp.status, 500)
    assert.deepEqual<ErrorRsp>(await rsp.json(), {
      error: 'server error',
      status: 500,
    })
  } finally {
    console.error = originalError
  }
})
