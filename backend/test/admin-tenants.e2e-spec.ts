import type { INestApplication } from '@nestjs/common'
import { VersioningType } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { createTestSchema, dropTestSchema, sql } from './support/database'
import { adminToken } from './support/tokens'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

const ROADS = {
  externalId: 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60',
  name: 'Road Conditions Service',
  slug: 'road-conditions',
}

describe('/api/v1/admin/tenants', () => {
  let app: INestApplication
  let schema: string

  beforeAll(async () => {
    schema = await createTestSchema()
    // DatabaseModule reads the schema when it's first imported, so set it before importing.
    process.env.POSTGRES_SCHEMA = schema
    const { AppModule } = await import('../src/app.module.js')
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    app.setGlobalPrefix('api')
    app.enableVersioning({ type: VersioningType.URI, prefix: 'v' })
    await app.init()
  })

  afterAll(async () => {
    await app?.close()
    await dropTestSchema(schema)
  })

  const api = () => request(app.getHttpServer())
  const asAdmin = (req: request.Test) => req.set('Authorization', `Bearer ${adminToken()}`)

  describe('creating', () => {
    it('registers a tenant, active, and records who did it', async () => {
      const response = await asAdmin(api().post('/api/v1/admin/tenants')).send(ROADS).expect(201)
      expect(response.body).toEqual({
        ...ROADS,
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        status: 'ACTIVE',
        createdAt: expect.any(String),
      })
      const { rows } = await sql(
        schema,
        'SELECT created_by, updated_by FROM tenant WHERE id = $1',
        [response.body.id],
      )
      expect(rows[0]).toEqual({ created_by: 'OPERATOR1', updated_by: 'OPERATOR1' })
    })

    it.each([
      [
        'slug',
        { ...ROADS, externalId: 'another-cstar-id' },
        'A tenant with the slug road-conditions is already registered.',
      ],
      [
        'CSTAR ID',
        { ...ROADS, slug: 'roads-two' },
        `A tenant with the CSTAR ID ${ROADS.externalId} is already registered.`,
      ],
    ])('refuses a %s that is already registered with 409', async (_case, body, detail) => {
      const response = await asAdmin(api().post('/api/v1/admin/tenants')).send(body).expect(409)
      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/)
      expect(response.body).toMatchObject({ title: 'Conflict', status: 409, detail })
    })

    it('refuses an invalid body with 400, naming each field', async () => {
      const response = await asAdmin(api().post('/api/v1/admin/tenants'))
        .send({
          externalId: '  ',
          name: 'x'.repeat(201),
          slug: 'Road_Conditions',
          status: 'ACTIVE',
        })
        .expect(400)
      const fields = (response.body.errors as { field: string }[]).map((error) => error.field)
      expect(new Set(fields)).toEqual(new Set(['externalId', 'name', 'slug', 'status']))
    })
  })

  describe('listing', () => {
    beforeAll(async () => {
      for (const slug of ['alpha-service', 'zulu-service']) {
        await asAdmin(api().post('/api/v1/admin/tenants'))
          .send({ externalId: `cstar-${slug}`, name: slug, slug })
          .expect(201)
      }
    })

    it('pages through every tenant in slug order', async () => {
      const slugs: string[] = []
      let cursor: string | null = null
      do {
        const query: Record<string, string | number> = { limit: 2, ...(cursor && { cursor }) }
        const page = await asAdmin(api().get('/api/v1/admin/tenants').query(query)).expect(200)
        slugs.push(...page.body.items.map((tenant: { slug: string }) => tenant.slug))
        cursor = page.body.nextCursor
      } while (cursor)
      expect(slugs).toEqual(['alpha-service', 'road-conditions', 'zulu-service'])
    })

    it.each([
      ['a limit over 200', { limit: 201 }],
      ['a limit of 0', { limit: 0 }],
      ['a cursor it never issued', { cursor: 'garbage' }],
    ])('refuses %s with 400', async (_case, query) => {
      await asAdmin(api().get('/api/v1/admin/tenants').query(query)).expect(400)
    })
  })

  describe('updating', () => {
    let id: string

    beforeAll(async () => {
      const { rows } = await sql(schema, "SELECT id FROM tenant WHERE slug = 'road-conditions'")
      id = rows[0].id
    })

    it('suspends and reactivates a tenant, changing only what was sent', async () => {
      const suspended = await asAdmin(api().patch(`/api/v1/admin/tenants/${id}`))
        .send({ status: 'SUSPENDED' })
        .expect(200)
      expect(suspended.body).toMatchObject({ ...ROADS, status: 'SUSPENDED' })

      const renamed = await asAdmin(api().patch(`/api/v1/admin/tenants/${id}`))
        .send({ name: 'Road Conditions', status: 'ACTIVE' })
        .expect(200)
      expect(renamed.body).toMatchObject({
        name: 'Road Conditions',
        status: 'ACTIVE',
        slug: ROADS.slug,
      })
    })

    it('refuses to change the slug or CSTAR ID', async () => {
      await asAdmin(api().patch(`/api/v1/admin/tenants/${id}`))
        .send({ slug: 'new-slug' })
        .expect(400)
    })

    it('returns 404 for a tenant that does not exist, and 400 for an ID that is not a UUID', async () => {
      await asAdmin(api().patch('/api/v1/admin/tenants/00000000-0000-4000-8000-000000000000'))
        .send({ name: 'x' })
        .expect(404)
      await asAdmin(api().patch('/api/v1/admin/tenants/road-conditions'))
        .send({ name: 'x' })
        .expect(400)
    })
  })

  describe('who may call', () => {
    it('refuses a request without a token with 401, as problem details', async () => {
      const response = await api().get('/api/v1/admin/tenants').expect(401)
      expect(response.body).toMatchObject({ type: 'about:blank', status: 401 })
    })

    it('refuses a signed-in user without CHOSEN_ADMIN with 403', async () => {
      await api()
        .get('/api/v1/admin/tenants')
        .set('Authorization', `Bearer ${adminToken({ client_roles: [] })}`)
        .expect(403)
    })

    it.each([['SOME_OTHER_ROLE'], ['CHOSEN_OPERATIONS_ADMIN']])(
      'refuses a signed-in user whose only SSO role is %s with 403',
      async (role) => {
        await api()
          .get('/api/v1/admin/tenants')
          .set('Authorization', `Bearer ${adminToken({ client_roles: [role] })}`)
          .expect(403)
      },
    )
  })

  describe('the database', () => {
    it('allows a client for exactly one of a tenant or a system role', async () => {
      const { rows } = await sql(schema, "SELECT id FROM tenant WHERE slug = 'road-conditions'")
      const tenantId = rows[0].id
      await sql(
        schema,
        "INSERT INTO api_client (client_id, tenant_id, label) VALUES ('C-1', $1, 'app')",
        [tenantId],
      )
      await sql(
        schema,
        "INSERT INTO api_client (client_id, system_role, label) VALUES ('C-2', 'NOTIFY', 'notify')",
      )
      await expect(
        sql(
          schema,
          "INSERT INTO api_client (client_id, tenant_id, system_role, label) VALUES ('C-3', $1, 'NOTIFY', 'both')",
          [tenantId],
        ),
      ).rejects.toThrow(/chk_api_client_owner/)
      await expect(
        sql(schema, "INSERT INTO api_client (client_id, label) VALUES ('C-4', 'neither')"),
      ).rejects.toThrow(/chk_api_client_owner/)
    })

    it('only accepts an https redirect URL', async () => {
      await expect(
        sql(
          schema,
          "UPDATE tenant SET redirect_url = 'http://roads.example.com' WHERE slug = 'road-conditions'",
        ),
      ).rejects.toThrow(/chk_tenant_redirect_url/)
    })
  })
})
