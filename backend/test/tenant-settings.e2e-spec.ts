import { ServiceUnavailableException } from '@nestjs/common'
import request from 'supertest'
import { CstarClient } from '../src/services/cstar/cstar.client'
import type { TestApp } from './support/app'
import { createTestApp } from './support/app'
import { sql } from './support/database'
import { signToken } from './support/tokens'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

const TENANT = 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60'
const UNREGISTERED = '2e8f4a6c-5b3d-4c7e-8a9f-1d2c3b4a5e02'

// Stands in for CSTAR: who holds which roles in which tenant.
const memberships: Record<string, Record<string, string[]>> = {
  ADMIN0000000000000000000000000001: {
    [TENANT]: ['CHOSEN_OPERATIONS_ADMIN'],
    [UNREGISTERED]: ['CHOSEN_OPERATIONS_ADMIN'],
  },
  VIEWER000000000000000000000000002: { [TENANT]: ['CHOSEN_VIEWER'] },
  OUTSIDER0000000000000000000000003: {},
}
let cstarDown = false
const cstar = {
  rolesFor: vi.fn(async (tenantId: string, userId: string) => {
    if (cstarDown)
      throw new ServiceUnavailableException("CHOSEN couldn't check your access with CSTAR.")
    return memberships[userId]?.[tenantId] ?? null
  }),
}

function staffToken(userId: string, overrides: Record<string, unknown> = {}) {
  return signToken({
    iss: process.env.KEYCLOAK_ISSUER,
    aud: process.env.KEYCLOAK_CLIENT_ID,
    azp: process.env.KEYCLOAK_CLIENT_ID,
    sub: `${userId}@idir`,
    idir_user_guid: userId,
    idir_username: userId.slice(0, 8),
    ...overrides,
  })
}

describe('/api/v1/tenant/settings', () => {
  let t: TestApp

  beforeAll(async () => {
    t = await createTestApp((builder) => builder.overrideProvider(CstarClient).useValue(cstar))
    await sql(
      t.schema,
      "INSERT INTO tenant (external_id, name, slug) VALUES ($1, 'Road Conditions Service', 'road-conditions')",
      [TENANT],
    )
  })

  afterAll(async () => {
    await t?.close()
  })

  const call = (
    method: 'get' | 'patch',
    userId: string,
    tenantId: string | null = TENANT,
    token = staffToken(userId),
  ) => {
    const req = request(t.app.getHttpServer())
      [method]('/api/v1/tenant/settings')
      .set('Authorization', `Bearer ${token}`)
    return tenantId ? req.set('X-Tenant-Id', tenantId) : req
  }

  it("shows the tenant's settings to any of its staff", async () => {
    const response = await call('get', 'VIEWER000000000000000000000000002').expect(200)
    expect(response.body).toEqual({ redirectUrl: null, defaultPendingExpiryMinutes: 1440 })
  })

  it('lets an operations admin change them, only as far as was sent', async () => {
    await call('patch', 'ADMIN0000000000000000000000000001')
      .send({ redirectUrl: 'https://roads.example.com/alerts/done' })
      .expect(200)
    const response = await call('patch', 'ADMIN0000000000000000000000000001')
      .send({ defaultPendingExpiryMinutes: 60 })
      .expect(200)
    expect(response.body).toEqual({
      redirectUrl: 'https://roads.example.com/alerts/done',
      defaultPendingExpiryMinutes: 60,
    })
    const cleared = await call('patch', 'ADMIN0000000000000000000000000001')
      .send({ redirectUrl: null })
      .expect(200)
    expect(cleared.body.redirectUrl).toBeNull()
  })

  it.each([
    ['an http redirect', { redirectUrl: 'http://roads.example.com/done' }],
    ['a javascript: redirect', { redirectUrl: 'javascript:alert(1)' }],
    ['an expiry over 7 days', { defaultPendingExpiryMinutes: 10081 }],
    ['an unknown setting', { name: 'Renamed' }],
  ])('refuses %s with 400', async (_case, body) => {
    await call('patch', 'ADMIN0000000000000000000000000001').send(body).expect(400)
  })

  it('refuses a viewer who tries to change them', async () => {
    await call('patch', 'VIEWER000000000000000000000000002')
      .send({ defaultPendingExpiryMinutes: 30 })
      .expect(403)
  })

  it('refuses someone who is not a member, and a tenant CHOSEN has no record of, the same way', async () => {
    const outsider = await call('get', 'OUTSIDER0000000000000000000000003').expect(403)
    const unregistered = await call(
      'get',
      'ADMIN0000000000000000000000000001',
      UNREGISTERED,
    ).expect(403)
    expect(outsider.body.detail).toBe(unregistered.body.detail)
  })

  it('needs the X-Tenant-Id header', async () => {
    await call('get', 'ADMIN0000000000000000000000000001', null).expect(400)
  })

  it("refuses a token that wasn't issued to CHOSEN, and an app's credentials", async () => {
    await call(
      'get',
      'ADMIN0000000000000000000000000001',
      TENANT,
      staffToken('ADMIN0000000000000000000000000001', { azp: 'another-app' }),
    ).expect(403)
    const appToken = signToken({
      iss: process.env.APIGW_ISSUER,
      aud: process.env.APIGW_AUDIENCE,
      azp: 'TEST-APP',
    })
    await call('get', 'ADMIN0000000000000000000000000001', TENANT, appToken).expect(401)
  })

  it('answers 503 when CSTAR is down, rather than guessing', async () => {
    cstarDown = true
    try {
      await call('get', 'ADMIN0000000000000000000000000001').expect(503)
    } finally {
      cstarDown = false
    }
  })
})
