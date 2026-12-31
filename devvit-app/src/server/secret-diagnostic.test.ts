import assert from 'node:assert/strict'
import {test} from 'node:test'
import {verifyBackendSharedSecret} from './secret-diagnostic.ts'

const testSecret = 'test-only-diagnostic-secret'

test('detects successful auth using one empty-post request', async () => {
  let requestCount = 0
  const result = await verifyBackendSharedSecret({
    getSecret: async () => testSecret,
    fetch: async (input, init) => {
      requestCount++
      assert.equal(
        input,
        'https://reddit-app-recommender-backend.vercel.app/api/recommend',
      )
      assert.equal(init?.method, 'POST')
      assert.equal(new Headers(init?.headers).get('x-api-key'), testSecret)
      assert.deepEqual(JSON.parse(String(init?.body)), {
        postId: 'devvit-secret-diagnostic',
        title: '',
        body: '',
      })
      return new Response(
        JSON.stringify({match: false, appId: null, reply: null}),
        {status: 200},
      )
    },
  })

  assert.equal(result, 'Authentication successful.')
  assert.equal(requestCount, 1)
})

test('detects invalid authentication without exposing response details', async () => {
  const result = await verifyBackendSharedSecret({
    getSecret: async () => testSecret,
    fetch: async () => new Response('private error detail', {status: 401}),
  })

  assert.equal(result, 'Authentication failed.')
})

test('reports missing or unreadable settings using fixed outcomes', async () => {
  const missing = await verifyBackendSharedSecret({
    getSecret: async () => undefined,
    fetch: async () => {
      throw new Error('fetch must not run without a secret')
    },
  })
  const unreadable = await verifyBackendSharedSecret({
    getSecret: async () => {
      throw new Error('private setting detail')
    },
    fetch: async () => {
      throw new Error('fetch must not run when settings fail')
    },
  })

  assert.equal(missing, 'Authentication failed.')
  assert.equal(unreadable, 'Backend unavailable.')
})

test('reports backend errors, invalid responses, and network failures safely', async () => {
  const statusFailure = await verifyBackendSharedSecret({
    getSecret: async () => testSecret,
    fetch: async () => new Response('private backend detail', {status: 503}),
  })
  const invalidResponse = await verifyBackendSharedSecret({
    getSecret: async () => testSecret,
    fetch: async () =>
      new Response(JSON.stringify({match: true}), {status: 200}),
  })
  const networkFailure = await verifyBackendSharedSecret({
    getSecret: async () => testSecret,
    fetch: async () => {
      throw new Error('private network detail')
    },
  })

  assert.equal(statusFailure, 'Backend unavailable.')
  assert.equal(invalidResponse, 'Backend unavailable.')
  assert.equal(networkFailure, 'Backend unavailable.')
})
