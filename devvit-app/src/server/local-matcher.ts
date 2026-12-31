export const MIN_SCORE = 4
export const MIN_MARGIN = 2

export type LocalCatalogApp = {
  id: string
  name: string
  keywords?: string[]
  exclusions?: string[]
  description?: string
  mainFeatures?: string[]
  useCases?: string[]
  targetUsers?: string[]
  limitations?: string[]
  summary?: string
  features?: string[]
  not_for?: string[]
}

export type LocalMatch = {
  match: boolean
  appId: string | null
  score: number
  margin: number
  reason: 'matched' | 'no_intent' | 'excluded' | 'low_score' | 'ambiguous'
}

type AppScore = {app: LocalCatalogApp; score: number; excluded: boolean}

export function normalizePostText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .toLocaleLowerCase('en')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function includesPhrase(text: string, phrase: string): boolean {
  const normalizedPhrase = normalizePostText(phrase)
  return (
    normalizedPhrase.length > 0 && ` ${text} `.includes(` ${normalizedPhrase} `)
  )
}

function tokenize(text: string): Set<string> {
  return new Set(text.split(' ').filter(word => word.length > 2))
}

function catalogText(app: LocalCatalogApp): string[] {
  return [
    app.name,
    app.description ?? '',
    ...(app.keywords ?? []),
    ...(app.mainFeatures ?? []),
    ...(app.useCases ?? []),
    ...(app.targetUsers ?? []),
    ...(app.limitations ?? []),
    app.summary ?? '',
    ...(app.features ?? []),
    ...(app.not_for ?? []),
  ]
}

function hasRecommendationIntent(
  text: string,
  productEvidence: boolean,
): boolean {
  const seeking =
    /\b(?:looking for|need|want|any|which|is there|does anyone know|can anyone recommend|could someone recommend|recommend|suggest(?:ion|ions)?)\b/.test(
      text,
    )
  const product =
    /\b(?:app|tool|service|platform|software|website|site)\b/.test(text)
  return (product && seeking) || (productEvidence && seeking)
}

function scoreApp(text: string, app: LocalCatalogApp): AppScore {
  const keywords = (app.keywords ?? []).filter(keyword =>
    includesPhrase(text, keyword),
  )
  const exclusions = (app.exclusions ?? []).filter(exclusion =>
    includesPhrase(text, exclusion),
  )
  const appNameMatched = includesPhrase(text, app.name)
  const postWords = tokenize(text)
  const catalogWords = new Set(
    catalogText(app).flatMap(value => [...tokenize(normalizePostText(value))]),
  )
  let catalogWordScore = 0
  for (const word of postWords) if (catalogWords.has(word)) catalogWordScore++
  const score =
    keywords.length * 3 + (appNameMatched ? 2 : 0) + catalogWordScore
  return {app, score, excluded: exclusions.length > 0}
}

export function matchRecommendation(
  postText: string,
  apps: readonly LocalCatalogApp[],
): LocalMatch {
  const normalized = normalizePostText(postText)
  const scores = apps.map(app => scoreApp(normalized, app))
  const hasProductEvidence = scores.some(({score}) => score > 0)
  if (!hasRecommendationIntent(normalized, hasProductEvidence)) {
    return {match: false, appId: null, score: 0, margin: 0, reason: 'no_intent'}
  }

  const eligible = scores
    .filter(result => !result.excluded)
    .sort(
      (left, right) =>
        right.score - left.score || left.app.id.localeCompare(right.app.id),
    )
  const best = eligible[0]
  if (!best || scores.every(result => result.excluded)) {
    return {match: false, appId: null, score: 0, margin: 0, reason: 'excluded'}
  }

  const runnerUpScore = eligible[1]?.score ?? 0
  const margin = best.score - runnerUpScore
  if (best.score < MIN_SCORE) {
    return {
      match: false,
      appId: null,
      score: best.score,
      margin,
      reason: 'low_score',
    }
  }
  if (eligible.length > 1 && margin < MIN_MARGIN) {
    return {
      match: false,
      appId: null,
      score: best.score,
      margin,
      reason: 'ambiguous',
    }
  }
  return {
    match: true,
    appId: best.app.id,
    score: best.score,
    margin,
    reason: 'matched',
  }
}
