export const DEFAULT_BOT_NAME = 'base-app-recommender'
export const DEFAULT_RECOMMENDATIONS_ENABLED = false

export function recommendationsAreEnabled(value: unknown): boolean {
  return value === true
}

export function normalizeBotName(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length < 3 ||
    value.length > 20 ||
    !/^[a-z][a-z0-9_-]*$/.test(value)
  ) {
    return DEFAULT_BOT_NAME
  }
  return value
}

export function useConfiguredBotName(reply: string, value: unknown): string {
  const botName = normalizeBotName(value)
  return reply.replace(/\bu\/Base_Bot\b/gi, `u/${botName}`)
}
