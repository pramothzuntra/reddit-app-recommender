/** Generic error detail for all responses. */
export type ErrorRsp = {error: string; status: number}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  OnAppInstall: 'internal/on/app/install',
  OnPostCreate: 'internal/on/post/create',
  OnPostDelete: 'internal/on/post/delete',
  VerifyBackendSecret: 'internal/menu/verify-backend-secret',
} as const

export const EndpointMethod = {
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnPostCreate]: 'POST',
  [Endpoint.OnPostDelete]: 'POST',
  [Endpoint.VerifyBackendSecret]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
