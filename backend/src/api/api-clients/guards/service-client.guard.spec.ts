import { generateKeyPairSync, sign } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import { Controller, Get, UseGuards } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import request from 'supertest'
import { AuthModule } from '../../../auth/auth.module'
import { ExplicitAuthGuard } from '../../../common/guards/explicit-auth.guard'
import type { Tenant } from '../../admin/tenants/entities/tenant.entity'
import { TenantStatus } from '../../admin/tenants/tenant-status.enum'
import { CurrentTenant } from '../decorators/current-tenant.decorator'
import { ApiClient } from '../entities/api-client.entity'
import { SystemRole } from '../system-role.enum'
import { NotifyClientGuard, ServiceClientGuard, TenantClientGuard } from './service-client.guard'

const APIGW_ISSUER = 'https://sso.example.test/auth/realms/apigw'
const APIGW_AUDIENCE = 'ap-gw-test-default-test'

// Stands in for Keycloak's published keys. Everything else (Passport, signature, expiry,
// issuer and audience checks) is the real code path.
const jwks = vi.hoisted(() => ({ publicKey: '', requestedUris: [] as string[] }))
vi.mock('jwks-rsa', () => ({
  passportJwtSecret: (options: { jwksUri: string }) => {
    jwks.requestedUris.push(options.jwksUri)
    return (_req: unknown, _rawJwt: unknown, done: (err: unknown, key?: string) => void) =>
      done(null, jwks.publicKey)
  },
}))

const realmKeys = generateKeyPairSync('rsa', { modulusLength: 2048 })
jwks.publicKey = realmKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString()

function signToken(overrides: Record<string, unknown> = {}): string {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const payload = {
    iss: APIGW_ISSUER,
    aud: APIGW_AUDIENCE,
    sub: 'service-account',
    exp: Math.floor(Date.now() / 1000) + 300,
    ...overrides,
  }
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(payload)}`
  return `${unsigned}.${sign('sha256', Buffer.from(unsigned), realmKeys.privateKey).toString('base64url')}`
}

const roadsTenant = { id: 'tenant-roads', status: TenantStatus.ACTIVE } as Tenant
const suspendedTenant = { id: 'tenant-old', status: TenantStatus.SUSPENDED } as Tenant

// The unrevoked clients the guard can find, by client ID. A revoked client is simply absent,
// because the guard's query only matches rows where revoked_at is null.
const clients: Record<string, Partial<ApiClient>> = {
  'D5C97345-ROADS': { clientId: 'D5C97345-ROADS', tenant: roadsTenant, systemRole: null },
  'D5C97345-OLD': { clientId: 'D5C97345-OLD', tenant: suspendedTenant, systemRole: null },
  'D5C97345-NOTIFY': { clientId: 'D5C97345-NOTIFY', tenant: null, systemRole: SystemRole.NOTIFY },
}
const lookups: unknown[] = []
const repository = {
  findOne: vi.fn(async (options: { where: { clientId: string } }) => {
    lookups.push(options.where)
    return clients[options.where.clientId] ?? null
  }),
}

@Controller('probe')
class ProbeController {
  @UseGuards(TenantClientGuard)
  @Get('tenant')
  tenant(@CurrentTenant() tenant: Tenant) {
    return tenant.id
  }

  @UseGuards(NotifyClientGuard)
  @Get('notify')
  notify() {
    return 'notify'
  }

  // A mistake: the base guard says nothing about which clients may call.
  @UseGuards(ServiceClientGuard)
  @Get('base')
  base() {
    return 'base'
  }
}

describe('TenantClientGuard and NotifyClientGuard', () => {
  let app: INestApplication

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ APIGW_ISSUER, APIGW_AUDIENCE })],
        }),
        AuthModule,
      ],
      controllers: [ProbeController],
      providers: [
        { provide: getRepositoryToken(ApiClient), useValue: repository },
        { provide: APP_GUARD, useClass: ExplicitAuthGuard },
      ],
    }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(() => {
    lookups.length = 0
  })

  const get = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get(path)
    return token ? req.set('Authorization', `Bearer ${token}`) : req
  }

  it("fetches the apigw realm's keys from the issuer's certs URL", () => {
    expect(jwks.requestedUris).toContain(`${APIGW_ISSUER}/protocol/openid-connect/certs`)
  })

  it('finds the tenant from the client ID, among unrevoked clients only', async () => {
    await get('/probe/tenant', signToken({ azp: 'D5C97345-ROADS' }))
      .expect(200)
      .expect('tenant-roads')
    expect(lookups).toEqual([{ clientId: 'D5C97345-ROADS', revokedAt: expect.anything() }])
  })

  it("lets Notify's client through to a Notify route", async () => {
    await get('/probe/notify', signToken({ azp: 'D5C97345-NOTIFY' })).expect(200)
  })

  it.each([
    ['no token', '/probe/tenant', undefined],
    [
      'a token for a client CHOSEN never issued, or revoked',
      '/probe/tenant',
      signToken({ azp: 'D5C97345-GONE' }),
    ],
    ['a token with no client ID', '/probe/tenant', signToken()],
    [
      'a staff sign-in token (standard realm)',
      '/probe/tenant',
      signToken({ azp: 'D5C97345-ROADS', iss: 'https://sso.example.test/auth/realms/standard' }),
    ],
    [
      "a token for another environment's gateway",
      '/probe/tenant',
      signToken({ azp: 'D5C97345-ROADS', aud: 'ap-gw-a88e8-default-prod' }),
    ],
    [
      'an expired token',
      '/probe/tenant',
      signToken({ azp: 'D5C97345-ROADS', exp: Math.floor(Date.now() / 1000) - 60 }),
    ],
  ])('refuses %s with 401', async (_case, path, token) => {
    await get(path, token).expect(401)
  })

  it.each([
    ["Notify's client on a tenant route", '/probe/tenant', 'D5C97345-NOTIFY'],
    ["a suspended tenant's client", '/probe/tenant', 'D5C97345-OLD'],
    ["a tenant's client on a Notify route", '/probe/notify', 'D5C97345-ROADS'],
  ])('refuses %s with 403', async (_case, path, azp) => {
    await get(path, signToken({ azp })).expect(403)
  })

  it.each([
    ['a tenant', 'D5C97345-ROADS'],
    ['Notify', 'D5C97345-NOTIFY'],
  ])(
    "refuses %s's client with 403, not a crash, on a route guarded by the base guard",
    async (_case, azp) => {
      await get('/probe/base', signToken({ azp })).expect(403)
    },
  )

  it('refuses an unknown client with 401 on a route guarded by the base guard', async () => {
    await get('/probe/base', signToken({ azp: 'D5C97345-GONE' })).expect(401)
  })
})
