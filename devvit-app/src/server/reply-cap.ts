const MAX_CONFIGURED_REPLY_CAP = 100
const SLOT_COUNT = MAX_CONFIGURED_REPLY_CAP
const SLOT_TTL_MS = 24 * 60 * 60 * 1000
export const DEFAULT_DAILY_CAP = 20

export type ReplyCapStore = {
  mGet: (keys: string[]) => Promise<(string | null | undefined)[]>
  set: (
    key: string,
    value: string,
    options: {nx: true; expiration: Date},
  ) => Promise<string>
}

export function normalizeReplyCap(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return DEFAULT_DAILY_CAP
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_CONFIGURED_REPLY_CAP
  ) {
    return DEFAULT_DAILY_CAP
  }
  return value
}

/**
 * Reserves one of a fixed set of expiring Redis slots. SET NX is the atomic
 * operation: competing triggers contend for the same first available slot.
 */
export async function reserveDailyReplySlot(
  store: ReplyCapStore,
  cap: number,
  now = Date.now(),
): Promise<boolean> {
  const safeCap = normalizeReplyCap(cap)
  const keys = Array.from(
    {length: SLOT_COUNT},
    (_, slot) => `recommendation:reply-cap:${slot}`,
  )

  while (true) {
    const values = await store.mGet(keys)
    const occupied = values.reduce(
      (count, value) => count + (value == null ? 0 : 1),
      0,
    )
    if (occupied >= safeCap) return false

    const freeSlot = values.findIndex(value => value == null)
    if (freeSlot < 0) return false
    const slotKey = keys[freeSlot]
    if (!slotKey) return false
    const result = await store.set(slotKey, '1', {
      nx: true,
      expiration: new Date(now + SLOT_TTL_MS),
    })
    if (result === 'OK') return true
  }
}
