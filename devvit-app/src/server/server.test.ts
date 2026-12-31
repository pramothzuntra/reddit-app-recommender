import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, test} from 'node:test'
import {reddit, redis} from '@devvit/web/server'
import {Endpoint, type ErrorRsp} from '../shared/api.ts'
import {onReq} from './server.ts'

let server: Server
let serverURL: string
const redisValues = new Set<string>()
const redisDel = redis.del.bind(redis)

before(async () => {
  redis.del = async key => {
    redisValues.delete(key)
  }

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

test('post deletion clears only the matching idempotency key', async () => {
  const key = 'recommendation:post:t3_deleted'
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
