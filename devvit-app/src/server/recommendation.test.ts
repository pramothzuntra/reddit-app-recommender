import assert from 'node:assert/strict'
import {test} from 'node:test'
import {
  type RecommendationDependencies,
  RecommendationError,
  type RecommendationPost,
  recommendForPost,
} from './recommendation.ts'
import {DEFAULT_BOT_NAME} from './settings.ts'

const samplePost: RecommendationPost = {
  id: 't3_example',
  title: 'Looking for an app',
  body: 'Please recommend something.',
}

function createDependencies(
  overrides: Partial<RecommendationDependencies> = {},
) {
  const calls = {
    fetch: [] as Array<{url: string; init: RequestInit}>,
    replies: [] as Array<{postId: string; text: string}>,
    released: [] as string[],
    claimExpirations: [] as Date[],
    completed: [] as Array<{postId: string; outcome: string; expiresAt: Date}>,
    capReservations: [] as number[],
  }
  const dependencies: RecommendationDependencies = {
    isEnabled: async () => true,
    getSecret: async () => 'test-shared-secret',
    claim: async (_postId, expiresAt) => {
      calls.claimExpirations.push(expiresAt)
      return true
    },
    release: async postId => {
      calls.released.push(postId)
    },
    getReplyCap: async () => 20,
    getBotName: async () => DEFAULT_BOT_NAME,
    reserveReplySlot: async cap => {
      calls.capReservations.push(cap)
      return true
    },
    complete: async (postId, outcome, expiresAt) => {
      calls.completed.push({postId, outcome, expiresAt})
    },
    fetch: async (input, init) => {
      calls.fetch.push({url: String(input), init: init ?? {}})
      return new Response(
        JSON.stringify({match: false, appId: null, reply: null}),
        {status: 200},
      )
    },
    reply: async (postId, text) => {
      calls.replies.push({postId, text})
    },
    ...overrides,
  }
  return {calls, dependencies}
}

test('posts a validated recommendation for Mungo and RentIt using the backend contract', async () => {
  for (const appId of ['mungo', 'rentit']) {
    const {calls, dependencies} = createDependencies({
      fetch: async (input, init) => {
        calls.fetch.push({url: String(input), init: init ?? {}})
        return new Response(
          JSON.stringify({match: true, appId, reply: `Try ${appId}.`}),
          {status: 200},
        )
      },
    })

    assert.equal(await recommendForPost(samplePost, dependencies), 'replied')
    assert.deepEqual(calls.replies, [
      {postId: samplePost.id, text: `Try ${appId}.`},
    ])
    assert.equal(
      calls.fetch[0]?.url,
      'https://reddit-app-recommender-backend.vercel.app/api/recommend',
    )
    const request = calls.fetch[0]?.init
    assert.equal(request?.method, 'POST')
    assert.equal(
      new Headers(request?.headers).get('Content-Type'),
      'application/json',
    )
    assert.equal(
      new Headers(request?.headers).get('x-api-key'),
      'test-shared-secret',
    )
    assert.deepEqual(JSON.parse(String(request?.body)), {
      postId: samplePost.id,
      title: samplePost.title,
      body: samplePost.body,
    })
    assert.ok(request?.signal instanceof AbortSignal)
  }
})

test('does not reply to a no-match decision', async () => {
  const {calls, dependencies} = createDependencies()
  assert.equal(await recommendForPost(samplePost, dependencies), 'no_match')
  assert.deepEqual(calls.replies, [])
  assert.equal(calls.capReservations.length, 0)
  assert.equal(calls.completed[0]?.outcome, 'no_match')
})

test('does not reply when the configured daily cap is reached', async () => {
  const {calls, dependencies} = createDependencies({
    fetch: async () =>
      new Response(
        JSON.stringify({match: true, appId: 'mungo', reply: 'Try Mungo.'}),
        {status: 200},
      ),
    getReplyCap: async () => 7,
    reserveReplySlot: async cap => {
      calls.capReservations.push(cap)
      return false
    },
  })
  assert.equal(
    await recommendForPost(samplePost, dependencies),
    'reply_cap_reached',
  )
  assert.deepEqual(calls.replies, [])
  assert.deepEqual(calls.capReservations, [7])
  assert.equal(calls.completed[0]?.outcome, 'reply_cap_reached')
})

test('keeps automatic recommendations disabled until a moderator enables them', async () => {
  const {calls, dependencies} = createDependencies({
    isEnabled: async () => false,
  })
  assert.equal(await recommendForPost(samplePost, dependencies), 'disabled')
  assert.equal(calls.fetch.length, 0)
  assert.deepEqual(calls.replies, [])
})

test('suppresses duplicate trigger deliveries before another backend request', async () => {
  const {calls, dependencies} = createDependencies({claim: async () => false})
  assert.equal(await recommendForPost(samplePost, dependencies), 'duplicate')
  assert.equal(calls.fetch.length, 0)
  assert.deepEqual(calls.replies, [])
})

test('keeps the post claim for seven days and handles concurrent deliveries once', async () => {
  const calls = {fetches: 0, claimed: false}
  let claimExpiration: Date | undefined
  const {dependencies} = createDependencies({
    claim: async (_postId, expiresAt) => {
      claimExpiration = expiresAt
      if (calls.claimed) return false
      calls.claimed = true
      return true
    },
    fetch: async () => {
      calls.fetches += 1
      await Promise.resolve()
      return new Response(
        JSON.stringify({match: false, appId: null, reply: null}),
        {status: 200},
      )
    },
  })
  const before = Date.now()
  const results = await Promise.all([
    recommendForPost(samplePost, dependencies),
    recommendForPost(samplePost, dependencies),
  ])
  assert.deepEqual(results.sort(), ['duplicate', 'no_match'])
  assert.equal(calls.fetches, 1)
  const expiration = claimExpiration?.getTime()
  assert.ok(expiration !== undefined)
  assert.ok(expiration >= before + 7 * 24 * 60 * 60 * 1000)
  assert.ok(expiration <= Date.now() + 7 * 24 * 60 * 60 * 1000)
})

test('does not contact the backend without the app-scoped shared secret', async () => {
  const {calls, dependencies} = createDependencies({
    getSecret: async () => undefined,
  })
  await assert.rejects(
    recommendForPost(samplePost, dependencies),
    error =>
      error instanceof RecommendationError &&
      error.category === 'missing_backend_secret',
  )
  assert.equal(calls.fetch.length, 0)
})

test('rejects malformed Reddit post IDs before claiming or contacting the backend', async () => {
  const {calls, dependencies} = createDependencies()
  await assert.rejects(
    recommendForPost({...samplePost, id: 'not-a-reddit-post'}, dependencies),
    error =>
      error instanceof RecommendationError && error.category === 'invalid_post',
  )
  assert.equal(calls.fetch.length, 0)
  assert.deepEqual(calls.released, [])
})

test('releases its idempotency claim after backend errors and rejects malformed decisions', async () => {
  const unavailable = createDependencies({
    fetch: async () => {
      throw new Error('private network detail')
    },
  })
  await assert.rejects(
    recommendForPost(samplePost, unavailable.dependencies),
    error =>
      error instanceof RecommendationError &&
      error.category === 'backend_unavailable',
  )
  assert.deepEqual(unavailable.calls.released, [samplePost.id])
  assert.deepEqual(unavailable.calls.replies, [])

  const invalidResponse = createDependencies({
    fetch: async () =>
      new Response(JSON.stringify({match: true, appId: 'unknown', reply: ''}), {
        status: 200,
      }),
  })
  await assert.rejects(
    recommendForPost(samplePost, invalidResponse.dependencies),
    error =>
      error instanceof RecommendationError &&
      error.category === 'invalid_backend_response',
  )
  assert.deepEqual(invalidResponse.calls.released, [samplePost.id])
  assert.deepEqual(invalidResponse.calls.replies, [])
})

test('retains the duplicate claim if Reddit reply submission has an uncertain outcome', async () => {
  const {calls, dependencies} = createDependencies({
    fetch: async () =>
      new Response(
        JSON.stringify({match: true, appId: 'mungo', reply: 'Try Mungo.'}),
        {status: 200},
      ),
    reply: async () => {
      throw new Error('private Reddit API detail')
    },
  })
  await assert.rejects(
    recommendForPost(samplePost, dependencies),
    error =>
      error instanceof RecommendationError &&
      error.category === 'reddit_reply_failed',
  )
  assert.deepEqual(calls.released, [])
})
