import type {VercelRequest, VercelResponse} from '@vercel/node'

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({error: 'method not allowed'})
  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json({ok: true})
}
