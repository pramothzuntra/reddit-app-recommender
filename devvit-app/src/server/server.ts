import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit, redis, settings} from '@devvit/web/server'
import type {
  PartialJsonValue,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {Endpoint, EndpointMethod, type ErrorRsp} from '../shared/api.ts'
import {runModeratorOnlyAction} from './moderator-auth.ts'
import {RecommendationError, recommendForPost} from './recommendation.ts'
import {reserveDailyReplySlot} from './reply-cap.ts'
import {verifyBackendSharedSecret} from './secret-diagnostic.ts'
import {recommendationsAreEnabled, useConfiguredBotName} from './settings.ts'

type AnyRsp = TriggerResponse | ErrorRsp | UiResponse

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (err) {
    const category =
      err instanceof RecommendationError ? err.category : 'internal_error'
    console.error(JSON.stringify({event: 'devvit_request_failure', category}))
    writeJson<ErrorRsp>(500, {error: 'server error', status: 500}, rspMsg)
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const endpoint = reqMsg.url?.slice(1) as Endpoint
  const method = EndpointMethod[endpoint]

  let rsp: AnyRsp
  if (method !== reqMsg.method) {
    rsp = {error: 'not found', status: 404}
  } else {
    switch (endpoint) {
      case Endpoint.OnAppInstall:
        rsp = await routeAppInstall()
        break
      case Endpoint.OnPostCreate:
        rsp = await routePostCreate(reqMsg)
        break
      case Endpoint.OnPostDelete:
        rsp = await routePostDelete(reqMsg)
        break
      case Endpoint.VerifyBackendSecret:
        rsp = await routeSecretDiagnostic()
        break
      default:
        endpoint satisfies never
        rsp = {error: 'not found', status: 404}
        break
    }
  }

  writeJson<PartialJsonValue>('status' in rsp ? rsp.status : 200, rsp, rspMsg)
}

async function routeAppInstall(): Promise<TriggerResponse> {
  return {}
}

async function routeSecretDiagnostic(): Promise<UiResponse | ErrorRsp> {
  const result = await runModeratorOnlyAction(
    {userId: context.userId, subredditName: context.subredditName},
    async (userId, subredditName) => {
      if (!userId.startsWith('t2_')) return false
      const user = await reddit.getUserById(userId as `t2_${string}`)
      const permissions =
        await user?.getModPermissionsForSubreddit(subredditName)
      return Boolean(permissions?.length)
    },
    () =>
      verifyBackendSharedSecret({
        getSecret: () => settings.get<string>('backendSharedSecret'),
        fetch,
      }),
  )

  if (!result.authorized) return {error: 'forbidden', status: 403}
  return {showToast: result.value}
}

async function routePostDelete(
  reqMsg: IncomingMessage,
): Promise<TriggerResponse> {
  const event = await readJson<unknown>(reqMsg)
  if (
    !isRecord(event) ||
    event.type !== 'PostDelete' ||
    typeof event.postId !== 'string' ||
    !event.postId.startsWith('t3_') ||
    event.postId.length <= 3 ||
    event.postId.length > 40
  ) {
    throw new RecommendationError('invalid_event')
  }
  await redis.del(`recommendation:handled:${event.postId}`)
  return {}
}

async function routePostCreate(
  reqMsg: IncomingMessage,
): Promise<TriggerResponse> {
  const event = await readJson<unknown>(reqMsg)
  if (!isRecord(event) || event.type !== 'PostCreate') {
    throw new RecommendationError('invalid_event')
  }
  const post = event.post
  if (post === undefined || post === null) {
    console.info(
      JSON.stringify({
        event: 'recommendation_trigger',
        outcome: 'missing_post',
      }),
    )
    return {}
  }
  if (
    !isRecord(post) ||
    typeof post.id !== 'string' ||
    typeof post.title !== 'string' ||
    typeof post.selftext !== 'string'
  ) {
    throw new RecommendationError('invalid_event')
  }

  const author = event.author
  if (isRecord(author) && author.accountType === 3) {
    logOutcome('skipped_bot_owned')
    return {}
  }
  if (
    post.nsfw === true ||
    post.deleted === true ||
    post.spam === true ||
    post.removed === true
  ) {
    logOutcome('skipped_ineligible_post')
    return {}
  }

  const outcome = await recommendForPost(
    {
      id: post.id,
      title: post.title,
      body: post.selftext,
    },
    {
      isEnabled: async () =>
        recommendationsAreEnabled(
          await settings.get<unknown>('recommendationsEnabled'),
        ),
      getSecret: () => settings.get<string>('backendSharedSecret'),
      claim: async (postId, expiresAt) =>
        (await redis.set(`recommendation:handled:${postId}`, 'processing', {
          nx: true,
          expiration: expiresAt,
        })) === 'OK',
      release: async postId => {
        await redis.del(`recommendation:handled:${postId}`)
      },
      getReplyCap: async () => settings.get<unknown>('dailyCap'),
      getBotName: () => settings.get<unknown>('botName'),
      reserveReplySlot: cap => reserveDailyReplySlot(redis, cap),
      complete: async (postId, outcome, expiresAt) => {
        await redis.set(`recommendation:handled:${postId}`, outcome, {
          expiration: expiresAt,
        })
      },
      fetch,
      reply: async (postId, text, botName) => {
        await reddit.submitComment({
          id: postId,
          text: useConfiguredBotName(text, botName),
          runAs: 'APP',
        })
      },
    },
  )
  logOutcome(outcome)
  return {}
}

function logOutcome(outcome: string): void {
  console.info(JSON.stringify({event: 'recommendation_trigger', outcome}))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  reqMsg.on('data', chunk => chunks.push(chunk))
  await once(reqMsg, 'end')
  return JSON.parse(`${Buffer.concat(chunks)}`)
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
