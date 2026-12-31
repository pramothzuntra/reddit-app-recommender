import assert from 'node:assert/strict'
import {test} from 'node:test'
import {normalizeReplyCap, reserveDailyReplySlot} from './reply-cap.ts'

test('uses the safe default and bounds configurable caps', () => {
  assert.equal(normalizeReplyCap(undefined), 20)
  assert.equal(normalizeReplyCap(0), 20)
  assert.equal(normalizeReplyCap(2.5), 20)
  assert.equal(normalizeReplyCap(8), 8)
  assert.equal(normalizeReplyCap(500), 100)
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
