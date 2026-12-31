import {timingSafeEqual} from 'node:crypto'
import {modelResultSchema} from './schema.js'
import type {App} from './schema.js'
import {buildPrompt} from './prompt.js'

export class LlmError extends Error { constructor(public status: 429 | 502, message: string) { super(message) } }
export function isAuthorized(supplied: unknown, expected: unknown): boolean {
  if (typeof supplied !== 'string' || !supplied || typeof expected !== 'string' || !expected) return false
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

type FailureCategory = 'network_error' | 'rate_limited' | 'provider_unavailable' | 'provider_rejected' | 'provider_refusal' | 'incomplete_output' | 'missing_content' | 'json_parsing' | 'schema_validation' | null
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

function retryDelayMs(response?: Response): number {
  const retryAfter = response?.headers.get('retry-after')
  if (!retryAfter) return 100
  const seconds = Number(retryAfter)
  const requestedMs = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now()
  return Number.isFinite(requestedMs) ? Math.min(Math.max(requestedMs, 0), 1000) : 100
}

function pause(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds))
}

export async function recommend(title: string, body: string, apps: App[], fetcher: typeof fetch = fetch) {
  const key = process.env.OPENROUTER_API_KEY
  const model = process.env.OPENROUTER_MODEL
  if (!key || !model) throw new LlmError(502, 'Recommendation service is not configured')
  const prompt = buildPrompt(title, body, apps)
  let lastFailure: FailureCategory = null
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
          messages: [
            {role: 'system', content: prompt.systemInstruction},
            {role: 'user', content: prompt.userContent},
          ],
        }),
      })
    } catch {
      logAttempt(attempt + 1, null, null, null, false, 'network_error')
      lastFailure = 'network_error'
      if (attempt === 0) { await pause(100); continue }
      break
    }
    if (response.status === 429) {
      logAttempt(attempt + 1, response.status, response.headers.get('x-request-id'), null, false, 'rate_limited')
      lastFailure = 'rate_limited'
      if (attempt === 0) { await pause(retryDelayMs(response)); continue }
      break
    }
    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 425 || response.status >= 500
      const category = retryable ? 'provider_unavailable' : 'provider_rejected'
      logAttempt(attempt + 1, response.status, response.headers.get('x-request-id'), null, false, category)
      lastFailure = category
      if (retryable && attempt === 0) { await pause(retryDelayMs(response)); continue }
      if (!retryable) throw new LlmError(502, 'Recommendation service returned an error')
      break
    }
    const headerRequestId = response.headers.get('x-request-id')
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      logAttempt(attempt + 1, response.status, headerRequestId, null, false, 'json_parsing')
      lastFailure = 'json_parsing'
      if (attempt === 0) await pause(100)
      continue
    }
    const envelope = typeof payload === 'object' && payload !== null ? payload as {
      id?: unknown
      choices?: {message?: {content?: unknown; refusal?: unknown}; finish_reason?: unknown}[]
    } : undefined
    const choice = Array.isArray(envelope?.choices) ? envelope.choices[0] : undefined
    const message = choice?.message
    const messageContent = assistantText(message?.content)
    const requestId = headerRequestId ?? (typeof envelope?.id === 'string' ? envelope.id : null)
    const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null
    const contentExists = messageContent.trim().length > 0
    if ((typeof message?.refusal === 'string' && message.refusal.trim()) || finishReason === 'content_filter') {
      logAttempt(attempt + 1, response.status, requestId, finishReason, contentExists, 'provider_refusal')
      throw new LlmError(502, 'Recommendation service returned an error')
    }
    if (finishReason === 'length' || finishReason === 'max_tokens') {
      logAttempt(attempt + 1, response.status, requestId, finishReason, contentExists, 'incomplete_output')
      lastFailure = 'incomplete_output'
      if (attempt === 0) await pause(100)
      continue
    }
    if (!contentExists) {
      logAttempt(attempt + 1, response.status, requestId, finishReason, false, 'missing_content')
      lastFailure = 'missing_content'
      if (attempt === 0) await pause(100)
      continue
    }
    const json = firstJsonObject(messageContent)
    if (!json) {
      logAttempt(attempt + 1, response.status, requestId, finishReason, true, 'json_parsing')
      lastFailure = 'json_parsing'
      if (attempt === 0) await pause(100)
      continue
    }
    let value: unknown
    try { value = JSON.parse(json) }
    catch {
      logAttempt(attempt + 1, response.status, requestId, finishReason, true, 'json_parsing')
      lastFailure = 'json_parsing'
      if (attempt === 0) await pause(100)
      continue
    }
    const validation = modelResultSchema.safeParse(value)
    if (!validation.success) {
      logAttempt(attempt + 1, response.status, requestId, finishReason, true, 'schema_validation')
      lastFailure = 'schema_validation'
      if (attempt === 0) await pause(100)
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
  if (lastFailure === 'rate_limited') throw new LlmError(429, 'Recommendation service is rate limited')
  if (lastFailure === 'network_error' || lastFailure === 'provider_unavailable') {
    throw new LlmError(502, 'Recommendation service timed out or is unavailable')
  }
  if (lastFailure === 'provider_rejected') {
    throw new LlmError(502, 'Recommendation service returned an error')
  }
  throw new LlmError(502, 'Recommendation service did not return the required JSON response')
}
