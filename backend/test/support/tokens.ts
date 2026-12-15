import { generateKeyPairSync, sign } from 'node:crypto'

/**
 * Signs tokens for tests with one key pair. A test file stands in for Keycloak's published keys
 * by mocking jwks-rsa to return {@link publicKeyPem}:
 *
 * ```ts
 * vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)
 * ```
 */
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })

export const publicKeyPem = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString()

export const jwksRsaMock = {
  passportJwtSecret:
    () => (_req: unknown, _rawJwt: unknown, done: (err: unknown, key?: string) => void) =>
      done(null, publicKeyPem),
}

export function signToken(payload: Record<string, unknown>): string {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const body = { exp: Math.floor(Date.now() / 1000) + 300, ...payload }
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(body)}`
  return `${unsigned}.${sign('sha256', Buffer.from(unsigned), keys.privateKey).toString('base64url')}`
}

/** A CHOSEN operator's token, from the issuer and client the test config names. */
export function adminToken(overrides: Record<string, unknown> = {}): string {
  return signToken({
    iss: process.env.KEYCLOAK_ISSUER,
    aud: process.env.KEYCLOAK_CLIENT_ID,
    azp: process.env.KEYCLOAK_CLIENT_ID,
    sub: 'operator-1',
    idir_username: 'OPERATOR1',
    client_roles: ['CHOSEN_ADMIN'],
    ...overrides,
  })
}
