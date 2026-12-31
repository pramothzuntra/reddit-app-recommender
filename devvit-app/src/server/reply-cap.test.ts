import assert from 'node:assert/strict'
import {test} from 'node:test'
import {
  DEFAULT_DAILY_CAP,
  normalizeReplyCap,
  reserveDailyReplySlot,
} from './reply-cap.ts'

test('uses the safe default and bounds configurable caps', () => {
  assert.equal(DEFAULT_DAILY_CAP, 20)
  assert.equal(normalizeReplyCap(undefined), DEFAULT_DAILY_CAP)
  assert.equal(normalizeReplyCap(0), DEFAULT_DAILY_CAP)
  assert.equal(normalizeReplyCap(-1), DEFAULT_DAILY_CAP)
  assert.equal(normalizeReplyCap(2.5), DEFAULT_DAILY_CAP)
  assert.equal(normalizeReplyCap(101), DEFAULT_DAILY_CAP)
  assert.equal(normalizeReplyCap('20'), DEFAULT_DAILY_CAP)
  assert.equal(normalizeReplyCap(1), 1)
  assert.equal(normalizeReplyCap(8), 8)
  assert.equal(normalizeReplyCap(100), 100)
})

test('never reserves more than the cap under concurrent requests', async () => {
  const values = new Map<string, string>()
  const expirations: Date[] = []
  const store = {
    mGet: async (keys: string[]) => {
      await Promise.resolve()
      return keys.map(key => values.get(key) ?? null)
    },
    set: async (key: string, value: string, options: {expiration: Date}) => {
      if (values.has(key)) return null as unknown as string
      values.set(key, value)
      expirations.push(options.expiration)
      return 'OK'
    },
  }

  const now = Date.UTC(2026, 11, 31)
  const results = await Promise.all(
    Array.from({length: 25}, () => reserveDailyReplySlot(store, 20, now)),
  )
  assert.equal(results.filter(Boolean).length, 20)
  assert.equal(values.size, 20)
  assert.ok(
    expirations.every(expiration => expiration.getTime() === now + 86_400_000),
  )
  assert.equal(await reserveDailyReplySlot(store, 20, now), false)
})

test('a lower configured cap counts existing unexpired slots', async () => {
  const values = new Map<string, string>([
    ['recommendation:reply-cap:0', '1'],
    ['recommendation:reply-cap:1', '1'],
  ])
  const store = {
    mGet: async (keys: string[]) => keys.map(key => values.get(key) ?? null),
    set: async (key: string, value: string) => {
      if (values.has(key)) return null as unknown as string
      values.set(key, value)
      return 'OK'
    },
  }
  assert.equal(await reserveDailyReplySlot(store, 2), false)
})
