import type {VercelRequest, VercelResponse} from '@vercel/node'
import {loadApps} from '../src/apps.js'
import {recommend, LlmError, isAuthorized} from '../src/llm.js'
import {makeReply} from '../src/reply.js'
import {requestSchema, isEmptyPost} from '../src/schema.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({error: 'method not allowed'})
  if (!isAuthorized(req.headers['x-api-key'] as string | undefined, process.env.BACKEND_SHARED_SECRET)) return res.status(401).json({error: 'unauthorized'})
  const body = requestSchema.safeParse(req.body)
  if (!body.success) return res.status(400).json({error: 'invalid request'})
  const {postId, title, body: postBody} = body.data
  const time = new Date().toISOString()
  try {
    if (isEmptyPost(title, postBody)) {
      console.info(JSON.stringify({postId, decision: 'no-match', appId: null, time}))
      return res.status(200).json({match: false, appId: null, reply: null})
    }
    const apps = await loadApps()
    const result = await recommend(title, postBody, apps)
    console.info(JSON.stringify({postId, decision: result.match ? 'match' : 'no-match', appId: result.app?.id ?? null, time}))
    return res.status(200).json(result.match ? {match: true, appId: result.app.id, reply: makeReply(result.app, result.why)} : {match: false, appId: null, reply: null})
  } catch (error) {
    if (error instanceof LlmError) return res.status(error.status).json({error: error.message})
    console.error(JSON.stringify({postId, decision: 'error', appId: null, time}))
    return res.status(502).json({error: 'recommendation service unavailable'})
  }
}
