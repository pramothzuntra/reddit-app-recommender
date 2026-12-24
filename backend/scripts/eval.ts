import {readFile, mkdir, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {knowledgePostsSchema} from '../src/schema.js'

const args = process.argv.slice(2)
const option = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const base = option('--url') ?? process.env.BACKEND_URL
const file = option('--file') ?? '../knowledge/test-posts.json'
const reportPath = option('--report') ?? 'reports/evaluation-report.json'
const {posts} = knowledgePostsSchema.parse(JSON.parse(await readFile(resolve(file), 'utf8')))
if (args.includes('--dry-run')) {
  console.info(JSON.stringify({dryRun: true, postsLoaded: posts.length, source: resolve(file)}, null, 2))
} else {
  if (!base) throw new Error('Set BACKEND_URL or pass --url https://backend.example')
  if (!process.env.BACKEND_SHARED_SECRET) throw new Error('BACKEND_SHARED_SECRET is required; no API request was sent')
const totals = {total: posts.length, processed: 0, correct: 0, falsePositives: 0, wrongApps: 0, missed: 0}
let wrongAppComparisonAvailable = false
let stoppedReason: string | null = null

for (let index = 0; index < posts.length; index++) {
  const post = posts[index]!
  const title = post.text.slice(0, 300)
  const body = post.text.slice(300, 2300)
  const expectedMatch = post.category === 'match'
  const response = await fetch(new URL('/api/recommend', base), {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'x-api-key': process.env.BACKEND_SHARED_SECRET},
    body: JSON.stringify({postId: post.id, title, body}),
  })
  if (response.status === 429) { stoppedReason = 'Endpoint returned HTTP 429'; break }
  if (!response.ok) { stoppedReason = `Endpoint returned HTTP ${response.status}`; break }
  const result = await response.json() as {match: boolean; appId: string | null}
  totals.processed++
  if (result.match && !expectedMatch) totals.falsePositives++
  else if (!result.match && expectedMatch) totals.missed++
  else if (result.match && expectedMatch) {
    if ('expectedAppId' in post) {
      wrongAppComparisonAvailable = true
      if (result.appId !== (post as typeof post & {expectedAppId: string}).expectedAppId) totals.wrongApps++
      else totals.correct++
    } else totals.correct++
  } else totals.correct++
  if (index < posts.length - 1) await new Promise(resolveDelay => setTimeout(resolveDelay, 4000))
}

const report = {
  generatedAt: new Date().toISOString(),
  endpoint: new URL('/api/recommend', base).toString(),
  source: resolve(file),
  ...totals,
  matchingAccuracy: totals.processed ? totals.correct / totals.processed : null,
  wrongAppComparisonAvailable,
  stoppedReason,
}
const destination = resolve(reportPath)
await mkdir(dirname(destination), {recursive: true})
await writeFile(destination, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
console.info(JSON.stringify(report, null, 2))
}
