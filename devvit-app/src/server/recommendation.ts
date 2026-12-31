import {normalizeReplyCap} from './reply-cap.ts'

const BACKEND_URL =
  'https://reddit-app-recommender-backend.vercel.app/api/recommend'
const REQUEST_TIMEOUT_MS = 25_000
const CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_REPLY_LENGTH = 10_000

export type RecommendationPost = {
  id: string
  title: string
  body: string
}

export type RecommendationOutcome =
  | 'disabled'
  | 'duplicate'
  | 'reply_cap_reached'
  | 'no_match'
  | 'replied'

type RecommendationDecision =
  | {match: true; appId: string; reply: string}
  | {match: false; appId: null; reply: null}

export type RecommendationFailure =
  | 'invalid_event'
  | 'missing_backend_secret'
  | 'invalid_post'
  | 'backend_unavailable'
  | 'invalid_backend_response'
  | 'reply_cap_unavailable'
  | 'reddit_reply_failed'

export class RecommendationError extends Error {
  readonly category: RecommendationFailure

  constructor(category: RecommendationFailure) {
    super(category)
    this.category = category
  }
}

export type RecommendationDependencies = {
  isEnabled: () => Promise<boolean>
  getSecret: () => Promise<string | undefined>
  claim: (postId: string, expiresAt: Date) => Promise<boolean>
  release: (postId: string) => Promise<void>
  reserveReplySlot: (cap: number) => Promise<boolean>
  getReplyCap: () => Promise<unknown>
  getBotName: () => Promise<unknown>
  complete: (
    postId: string,
    outcome: 'no_match' | 'reply_cap_reached' | 'replied',
    expiresAt: Date,
  ) => Promise<void>
  fetch: typeof fetch
  reply: (
    postId: `t3_${string}`,
    text: string,
    botName: unknown,
  ) => Promise<void>
}

function parseDecision(value: unknown): RecommendationDecision | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return undefined
  const decision = value as Record<string, unknown>
  if (
    decision.match === false &&
    decision.appId === null &&
    decision.reply === null
  ) {
    return {match: false, appId: null, reply: null}
  }
  if (
    decision.match === true &&
    typeof decision.appId === 'string' &&
    decision.appId.trim().length > 0 &&
    typeof decision.reply === 'string' &&
    decision.reply.trim().length > 0 &&
    decision.reply.length <= MAX_REPLY_LENGTH
  ) {
    return {match: true, appId: decision.appId, reply: decision.reply}
  }
  return undefined
}

export async function recommendForPost(
  post: RecommendationPost,
  dependencies: RecommendationDependencies,
): Promise<RecommendationOutcome> {
  const postId = post.id
  if (!isRedditPostId(postId)) {
    throw new RecommendationError('invalid_post')
  }

  if (!(await dependencies.isEnabled())) return 'disabled'

  const secret = await dependencies.getSecret()
  if (!secret) throw new RecommendationError('missing_backend_secret')

  const expiresAt = new Date(Date.now() + CLAIM_TTL_MS)
  const claimed = await dependencies.claim(postId, expiresAt)
  if (!claimed) return 'duplicate'

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await dependencies.fetch(BACKEND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': secret,
      },
      body: JSON.stringify({
        postId: post.id,
        title: post.title.slice(0, 300),
        body: post.body.slice(0, 2000),
      }),
      signal: controller.signal,
    })
  } catch {
    clearTimeout(timeout)
    await dependencies.release(postId)
    throw new RecommendationError('backend_unavailable')
  }

  if (!response.ok) {
    clearTimeout(timeout)
    await dependencies.release(postId)
    throw new RecommendationError('backend_unavailable')
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    clearTimeout(timeout)
    await dependencies.release(postId)
    throw new RecommendationError('invalid_backend_response')
  }
  clearTimeout(timeout)

  const decision = parseDecision(payload)
  if (!decision) {
    await dependencies.release(postId)
    throw new RecommendationError('invalid_backend_response')
  }
  if (!decision.match) {
    await dependencies.complete(postId, 'no_match', expiresAt)
    return 'no_match'
  }

  let hasReplySlot: boolean
  try {
    hasReplySlot = await dependencies.reserveReplySlot(
      normalizeReplyCap(await dependencies.getReplyCap()),
    )
  } catch {
    await dependencies.release(postId)
    throw new RecommendationError('reply_cap_unavailable')
  }
  if (!hasReplySlot) {
    await dependencies.complete(postId, 'reply_cap_reached', expiresAt)
    return 'reply_cap_reached'
  }

  try {
    await dependencies.reply(
      postId,
      decision.reply,
      await dependencies.getBotName(),
    )
  } catch {
    throw new RecommendationError('reddit_reply_failed')
  }
  await dependencies.complete(postId, 'replied', expiresAt)
  return 'replied'
}

function isRedditPostId(value: string): value is `t3_${string}` {
  return value.startsWith('t3_') && value.length > 3 && value.length <= 40
}
