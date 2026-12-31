import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {
  type LocalCatalogApp,
  matchRecommendation,
  normalizePostText,
} from './local-matcher.ts'

const catalog = JSON.parse(
  await readFile(
    new URL('../../../knowledge/apps.json', import.meta.url),
    'utf8',
  ),
) as {apps: LocalCatalogApp[]}
const apps = catalog.apps

test('normalizes case, punctuation, and unicode accents', () => {
  assert.equal(normalizePostText('CAFÉ—Dog!'), 'cafe dog')
})

test('matches Mungo pet sitting requests', () => {
  const result = matchRecommendation(
    'Looking for a pet sitter for my dog while I travel.',
    apps,
  )
  assert.equal(result.match, true)
  assert.equal(result.appId, 'mungo')
})

test('matches RentIt rental search requests', () => {
  const result = matchRecommendation(
    'Which app can I use to find a house for rent?',
    apps,
  )
  assert.equal(result.match, true)
  assert.equal(result.appId, 'rentit')
})

test('does not match off-topic posts', () => {
  assert.equal(
    matchRecommendation('What should I cook with chickpeas?', apps).match,
    false,
  )
})

test('does not match near-miss posts without app-seeking intent', () => {
  assert.equal(
    matchRecommendation('How can I keep my dog active indoors?', apps).match,
    false,
  )
})

test('keeps advice-only questions as no-match', () => {
  assert.equal(
    matchRecommendation('My dog is scratching a lot. What should I do?', apps)
      .match,
    false,
  )
})

test('applies app-specific exclusion keywords', () => {
  const result = matchRecommendation(
    'Can anyone recommend an app for a veterinary emergency?',
    apps,
  )
  assert.equal(result.match, false)
  assert.notEqual(result.reason, 'matched')
})

test('returns no-match for ambiguous top scores within MIN_MARGIN', () => {
  const ambiguousApps: LocalCatalogApp[] = [
    {id: 'alpha', name: 'Alpha', keywords: ['garden planner']},
    {id: 'beta', name: 'Beta', keywords: ['garden planner']},
  ]
  const result = matchRecommendation(
    'Need an app for a garden planner.',
    ambiguousApps,
  )
  assert.equal(result.match, false)
  assert.equal(result.reason, 'ambiguous')
  assert.equal(result.margin, 0)
})

test('does not treat general advice wording as recommendation intent', () => {
  const result = matchRecommendation(
    'How much rent can I afford on my salary?',
    apps,
  )
  assert.equal(result.match, false)
  assert.equal(result.reason, 'no_intent')
})
