import {readFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {
  type LocalCatalogApp,
  MIN_MARGIN,
  MIN_SCORE,
  matchRecommendation,
} from '../src/server/local-matcher.ts'

type TestPost = {
  id: string
  title?: string
  body?: string
  category: string
  expect_app: string | null
}

const here = dirname(fileURLToPath(import.meta.url))
const catalogPath = resolve(here, '../../knowledge/apps.json')
const postsPath = resolve(here, '../../knowledge/test-posts.json')
const catalog = JSON.parse(await readFile(catalogPath, 'utf8')) as {
  apps: LocalCatalogApp[]
}
const dataset = JSON.parse(await readFile(postsPath, 'utf8')) as {
  posts: TestPost[]
}

const categories = new Map<
  string,
  {
    total: number
    correct: number
    falsePositives: number
    falseNegatives: number
    wrongAppSelections: number
  }
>()
let correct = 0
let falsePositives = 0
let falseNegatives = 0
let wrongAppSelections = 0
const mistakes: Array<{
  id: string
  category: string
  expectedAppId: string | null
  actualAppId: string | null
  reason: string
}> = []

for (const post of dataset.posts) {
  const text = `${post.title ?? ''} ${post.body ?? ''}`.trim()
  const result = matchRecommendation(text, catalog.apps)
  const expected = post.expect_app
  const group = categories.get(post.category) ?? {
    total: 0,
    correct: 0,
    falsePositives: 0,
    falseNegatives: 0,
    wrongAppSelections: 0,
  }
  group.total++

  if (expected === result.appId) {
    correct++
    group.correct++
  } else if (expected === null && result.match) {
    falsePositives++
    group.falsePositives++
  } else if (expected !== null && result.appId === null) {
    falseNegatives++
    group.falseNegatives++
  } else {
    wrongAppSelections++
    group.wrongAppSelections++
  }
  if (expected !== result.appId) {
    mistakes.push({
      id: post.id,
      category: post.category,
      expectedAppId: expected,
      actualAppId: result.appId,
      reason: result.reason,
    })
  }
  categories.set(post.category, group)
}

const total = dataset.posts.length
console.info(
  JSON.stringify(
    {
      evaluation:
        'offline local matcher; full supplied dataset, not an independent holdout',
      dataset: postsPath,
      thresholds: {MIN_SCORE, MIN_MARGIN},
      total,
      correct,
      overallAccuracy: total ? correct / total : null,
      falsePositives,
      falseNegatives,
      wrongAppSelections,
      mistakes,
      perCategory: Object.fromEntries(categories),
    },
    null,
    2,
  ),
)
