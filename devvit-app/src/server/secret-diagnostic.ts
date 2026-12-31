const BACKEND_URL =
  'https://reddit-app-recommender-backend.vercel.app/api/recommend'
const REQUEST_TIMEOUT_MS = 8_000
const DIAGNOSTIC_POST_ID = 'devvit-secret-diagnostic'

export type SecretDiagnosticOutcome =
  | 'Authentication successful.'
  | 'Authentication failed.'
  | 'Backend unavailable.'

export type SecretDiagnosticDependencies = {
  getSecret: () => Promise<string | undefined>
  fetch: typeof fetch
}

/** Make one empty-post request and return only a fixed diagnostic outcome. */
export async function verifyBackendSharedSecret(
  dependencies: SecretDiagnosticDependencies,
): Promise<SecretDiagnosticOutcome> {
  let secret: string | undefined
  try {
    secret = await dependencies.getSecret()
  } catch {
    return 'Backend unavailable.'
  }
  if (!secret) return 'Authentication failed.'

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await dependencies.fetch(BACKEND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': secret,
      },
      body: JSON.stringify({
        postId: DIAGNOSTIC_POST_ID,
        title: '',
        body: '',
      }),
      signal: controller.signal,
    })

    if (response.status === 401) return 'Authentication failed.'
    if (!response.ok) return 'Backend unavailable.'

    const result: unknown = await response.json()
    if (
      isRecord(result) &&
      result.match === false &&
      result.appId === null &&
      result.reply === null
    ) {
      return 'Authentication successful.'
    }
    return 'Backend unavailable.'
  } catch {
    return 'Backend unavailable.'
  } finally {
    clearTimeout(timeout)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
