import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit, redis, settings} from '@devvit/web/server'
import type {
  PartialJsonValue,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type GetCounterRsp,
  type IncCounterReq,
  type IncCounterRsp,
} from '../shared/api.ts'
import {dbGetCounter, dbIncCounter} from './db.ts'
import {RecommendationError, recommendForPost} from './recommendation.ts'

type AnyRsp =
  | GetCounterRsp
  | IncCounterRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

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
      case Endpoint.GetCounter:
        rsp = await routeGetCounter()
        break
      case Endpoint.IncCounter:
        rsp = await routeInc(reqMsg)
        break
      case Endpoint.OnMenuNewPost:
        rsp = await routeMenuNewPost()
        break
      case Endpoint.OnAppInstall:
        rsp = await routeAppInstall()
        break
      case Endpoint.OnPostCreate:
        rsp = await routePostCreate(reqMsg)
        break
      default:
        endpoint satisfies never
        rsp = {error: 'not found', status: 404}
        break
    }
  }

  writeJson<PartialJsonValue>('status' in rsp ? rsp.status : 200, rsp, rspMsg)
}

async function routeGetCounter(): Promise<GetCounterRsp> {
  const t3 = context.postId
  if (!t3) throw Error('no t3')
  return {count: await dbGetCounter(t3)}
}

async function routeInc(reqMsg: IncomingMessage): Promise<IncCounterRsp> {
  const t3 = context.postId
  if (!t3) throw Error('no t3')
  const req = await readJson<IncCounterReq>(reqMsg)
  return {count: await dbIncCounter(t3, req.amount)}
}

async function routeMenuNewPost(): Promise<UiResponse> {
  const post = await reddit.submitCustomPost({title: context.appSlug})
  return {
    showToast: {text: `Post ${post.id} created.`, appearance: 'success'},
    navigateTo: post.url,
  }
}

async function routeAppInstall(): Promise<TriggerResponse> {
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

  const outcome = await recommendForPost(
    {
      id: post.id,
      title: post.title,
      body: post.selftext,
    },
    {
      isEnabled: async () =>
        (await settings.get<boolean>('recommendationsEnabled')) === true,
      getSecret: () => settings.get<string>('backendSharedSecret'),
      claim: async (postId, expiresAt) =>
        (await redis.set(`recommendation:post:${postId}`, 'processing', {
          nx: true,
          expiration: expiresAt,
        })) === 'OK',
      release: async postId => {
        await redis.del(`recommendation:post:${postId}`)
      },
      fetch,
      reply: async (postId, text) => {
        await reddit.submitComment({id: postId, text, runAs: 'APP'})
      },
    },
  )
  console.info(JSON.stringify({event: 'recommendation_trigger', outcome}))
  return {}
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
