import {timingSafeEqual} from 'node:crypto'
import {modelResultSchema} from './schema.js'
import type {App} from './schema.js'
import {buildPrompt} from './prompt.js'

export class LlmError extends Error { constructor(public status: 429 | 502, message: string) { super(message) } }
export function isAuthorized(supplied: string | undefined, expected: string | undefined): boolean {
  if (!supplied || !expected) return false
  const a = Buffer.from(supplied), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
export function firstJsonObject(text: string): string | undefined {
  const start = text.indexOf('{')
  if (start < 0) return undefined
  let depth = 0, quoted = false, escaped = false
  for (let i = start; i < text.length; i++) {
    const char = text[i]!
    if (quoted) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') quoted = false
      continue
    }
    if (char === '"') quoted = true
    else if (char === '{') depth++
    else if (char === '}' && --depth === 0) return text.slice(start, i + 1)
  }
  return undefined
}
function assistantText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.flatMap(part => {
    if (typeof part !== 'object' || part === null) return []
    const item = part as {type?: unknown; text?: unknown}
    return item.type === 'text' && typeof item.text === 'string' ? [item.text] : []
  }).join('')
}

const responseFormat = {
  type: 'json_schema',
  json_schema: {
    name: 'reddit_app_recommendation',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        match: {type: 'boolean'},
        appId: {type: ['string', 'null']},
        why: {type: 'string'},
      },
      required: ['match', 'appId', 'why'],
      additionalProperties: false,
    },
  },
} as const

type FailureCategory = 'network_error' | 'http_error' | 'missing_content' | 'json_parsing' | 'schema_validation' | null
function logAttempt(attempt: number, httpStatus: number | null, requestId: string | null, finishReason: string | null, contentExists: boolean, failureCategory: FailureCategory): void {
  console.info(JSON.stringify({
    event: 'openrouter_attempt',
    attempt,
    httpStatus,
    requestId: requestId?.slice(0, 200) ?? null,
    finishReason: finishReason?.slice(0, 64) ?? null,
    contentExists,
    failureCategory,
  }))
}

export async function recommend(title: string, body: string, apps: App[], fetcher: typeof fetch = fetch) {
  const key = process.env.OPENROUTER_API_KEY
  const model = process.env.OPENROUTER_MODEL
  if (!key || !model) throw new LlmError(502, 'Recommendation service is not configured')
  for (let attempt = 0; attempt < 2; attempt++) {
    const maxTokens = attempt === 0 ? 1200 : 1800
    let response: Response
    try {
      response = await fetcher('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(20_000),
        headers: {'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: maxTokens,
          reasoning: {enabled: false},
          provider: {require_parameters: true},
          response_format: responseFormat,
          messages: [{role: 'user', content: buildPrompt(title, body, apps)}],
        }),
      })
    } catch {
      logAttempt(attempt + 1, null, null, null, false, 'network_error')
      throw new LlmError(502, 'Recommendation service timed out or is unavailable')
    }
    if (response.status === 429) {
      logAttempt(attempt + 1, response.status, response.headers.get('x-request-id'), null, false, 'http_error')
      throw new LlmError(429, 'Recommendation service is rate limited')
    }
    if (!response.ok) {
      logAttempt(attempt + 1, response.status, response.headers.get('x-request-id'), null, false, 'http_error')
      throw new LlmError(502, 'Recommendation service returned an error')
    }
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      logAttempt(attempt + 1, response.status, response.headers.get('x-request-id'), null, false, 'json_parsing')
      continue
    }
    const envelope = typeof payload === 'object' && payload !== null ? payload as {
      id?: unknown
      choices?: {message?: {content?: unknown}; finish_reason?: unknown}[]
    } : undefined
    const choice = Array.isArray(envelope?.choices) ? envelope.choices[0] : undefined
    const messageContent = assistantText(choice?.message?.content)
    const requestId = response.headers.get('x-request-id') ?? (typeof envelope?.id === 'string' ? envelope.id : null)
    const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null
    const contentExists = messageContent.trim().length > 0
    if (!contentExists) {
      logAttempt(attempt + 1, response.status, requestId, finishReason, false, 'missing_content')
      continue
    }
    const json = firstJsonObject(messageContent)
    if (!json) {
      logAttempt(attempt + 1, response.status, requestId, finishReason, true, 'json_parsing')
      continue
    }
    let value: unknown
    try { value = JSON.parse(json) }
    catch {
      logAttempt(attempt + 1, response.status, requestId, finishReason, true, 'json_parsing')
      continue
    }
    const validation = modelResultSchema.safeParse(value)
    if (!validation.success) {
      logAttempt(attempt + 1, response.status, requestId, finishReason, true, 'schema_validation')
      continue
    }
    const parsed = validation.data
    logAttempt(attempt + 1, response.status, requestId, finishReason, true, null)
    if (parsed.match && parsed.appId) {
      const app = apps.find(item => item.id === parsed.appId)
      if (!app) return {match: false as const, app: null, why: ''}
      return {match: true as const, app, why: parsed.why.replace(/[\r\n]+/g, ' ').trim().slice(0, 300)}
    }
    return {match: false as const, app: null, why: ''}
  }
  throw new LlmError(502, 'Recommendation service did not return the required JSON response')
}
