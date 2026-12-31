import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {
  DEFAULT_BOT_NAME,
  DEFAULT_RECOMMENDATIONS_ENABLED,
  normalizeBotName,
  recommendationsAreEnabled,
  useConfiguredBotName,
} from './settings.ts'

test('Devvit manifest declares safe defaults for moderator controls', async () => {
  const manifest = JSON.parse(
    await readFile(new URL('../../devvit.json', import.meta.url), 'utf8'),
  ) as {
    settings: {
      global: Record<string, {defaultValue?: unknown}>
      subreddit: Record<string, {defaultValue?: unknown}>
    }
  }
  assert.equal(
    manifest.settings.subreddit.recommendationsEnabled?.defaultValue,
    false,
  )
  assert.equal(manifest.settings.subreddit.dailyCap?.defaultValue, 20)
  assert.equal(manifest.settings.global.botName?.defaultValue, DEFAULT_BOT_NAME)
})

test('recommendations default off and only an explicit boolean enables them', () => {
  assert.equal(DEFAULT_RECOMMENDATIONS_ENABLED, false)
  assert.equal(recommendationsAreEnabled(undefined), false)
  assert.equal(recommendationsAreEnabled(false), false)
  assert.equal(recommendationsAreEnabled('true'), false)
  assert.equal(recommendationsAreEnabled(true), true)
})

test('validates the bot account name and falls back to the app slug', () => {
  assert.equal(DEFAULT_BOT_NAME, 'base-app-recommender')
  assert.equal(normalizeBotName(undefined), DEFAULT_BOT_NAME)
  assert.equal(normalizeBotName('other-bot'), 'other-bot')
  assert.equal(normalizeBotName('Base_Bot'), DEFAULT_BOT_NAME)
  assert.equal(normalizeBotName('not a name'), DEFAULT_BOT_NAME)
  assert.equal(normalizeBotName('x'.repeat(21)), DEFAULT_BOT_NAME)
})

test('uses the configured account name in the backend reply footer', () => {
  assert.equal(
    useConfiguredBotName('I am u/Base_Bot.', undefined),
    'I am u/base-app-recommender.',
  )
  assert.equal(
    useConfiguredBotName('I am u/Base_Bot.', 'community-helper'),
    'I am u/community-helper.',
  )
})
