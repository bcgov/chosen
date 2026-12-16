import request from 'supertest'
import type { TestApp, TestTenant } from './support/app'
import { createTenantWithClient, createTestApp, serviceToken } from './support/app'
import { sql } from './support/database'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

const ROAD_CLOSURES = {
  key: 'road-closures',
  name: 'Road closure alerts',
  description: 'Closures and major delays on provincial highways.',
  channels: [
    {
      channel: 'EMAIL',
      confirmationTemplate: {
        inline: { subject: 'Confirm', body: 'Confirm here: ((confirmUrl))' },
      },
    },
    {
      channel: 'SMS',
      smsKeyword: 'ROADS',
      confirmationTemplate: { notifyTemplateId: '8f14e45f-ea8b-4d1c-9b3a-2e6c7d0f5a91' },
      optOutReplyTemplate: { inline: { body: "You won't get road closure texts any more." } },
    },
  ],
  filterFields: [
    {
      name: 'region',
      label: 'Region',
      dataType: 'TEXT',
      matchType: 'EXACT',
      allowedValues: ['victoria', 'nanaimo'],
    },
  ],
}

describe('/api/v1/topics', () => {
  let t: TestApp
  let roads: TestTenant
  let other: TestTenant

  beforeAll(async () => {
    t = await createTestApp()
    roads = await createTenantWithClient(t.schema, 'road-conditions')
    other = await createTenantWithClient(t.schema, 'wildfire-updates')
  })

  afterAll(async () => {
    await t?.close()
  })

  const as = (tenant: TestTenant) => {
    const auth = (req: request.Test) => req.set('Authorization', `Bearer ${tenant.token}`)
    const api = request(t.app.getHttpServer())
    return {
      get: (path: string) => auth(api.get(path)),
      post: (path: string, body?: object) => auth(api.post(path)).send(body),
      patch: (path: string, body: object) => auth(api.patch(path)).send(body),
      put: (path: string, body: object) => auth(api.put(path)).send(body),
      delete: (path: string) => auth(api.delete(path)),
    }
  }

  describe('creating', () => {
    it("creates a topic for the caller's tenant, with its channels and filter fields", async () => {
      const response = await as(roads).post('/api/v1/topics', ROAD_CLOSURES).expect(201)
      expect(response.body).toMatchObject({
        key: 'road-closures',
        tenantId: roads.externalId,
        status: 'ACTIVE',
        confirmationRequired: true,
        pendingExpiryMinutes: null,
        channels: ROAD_CLOSURES.channels,
        filterFields: [{ ...ROAD_CLOSURES.filterFields[0], allowMultiple: true, required: false }],
      })
      const { rows } = await sql(t.schema, 'SELECT created_by FROM topic WHERE key = $1', [
        'road-closures',
      ])
      expect(rows[0].created_by).toBe('TEST-ROAD-CONDITIONS')
    })

    it('refuses a tenant in the body: the tenant only ever comes from the credentials', async () => {
      const response = await as(roads)
        .post('/api/v1/topics', { ...ROAD_CLOSURES, key: 'sneaky', tenantId: other.externalId })
        .expect(400)
      expect(response.body.errors).toEqual([
        { field: 'tenantId', message: 'property tenantId should not exist' },
      ])
    })

    it('refuses a key the tenant already uses, but another tenant can use it', async () => {
      await as(roads)
        .post('/api/v1/topics', { ...ROAD_CLOSURES, channels: [ROAD_CLOSURES.channels[0]] })
        .expect(409)
      await as(other)
        .post('/api/v1/topics', { ...ROAD_CLOSURES, channels: [ROAD_CLOSURES.channels[0]] })
        .expect(201)
    })

    it('refuses an SMS keyword another topic has, in any tenant', async () => {
      const response = await as(other)
        .post('/api/v1/topics', {
          ...ROAD_CLOSURES,
          key: 'fire-roads',
          channels: [ROAD_CLOSURES.channels[1]],
        })
        .expect(409)
      expect(response.body.detail).toBe('The SMS keyword ROADS is already used by another topic.')
    })

    it.each([
      [
        'a reserved keyword',
        [{ ...ROAD_CLOSURES.channels[1], smsKeyword: 'ARRET' }],
        'channels[0].smsKeyword',
      ],
      [
        'a keyword on an email channel',
        [{ ...ROAD_CLOSURES.channels[0], smsKeyword: 'MAIL' }],
        'channels[0].smsKeyword',
      ],
      [
        'an SMS channel without a keyword',
        [{ channel: 'SMS', confirmationTemplate: { notifyTemplateId: 'x' } }],
        'channels[0].smsKeyword',
      ],
      ['an unknown channel', [{ channel: 'FAX' }], 'channels[0].channel'],
      [
        'no confirmation template while confirmation is required',
        [{ channel: 'EMAIL' }],
        'channels[0].confirmationTemplate',
      ],
      [
        'a template with both a Notify ID and inline content',
        [
          {
            channel: 'EMAIL',
            confirmationTemplate: { notifyTemplateId: 'x', inline: { body: '((confirmUrl))' } },
          },
        ],
        'channels[0].confirmationTemplate',
      ],
      [
        'an inline confirmation email without the link',
        [{ channel: 'EMAIL', confirmationTemplate: { inline: { body: 'Hi' } } }],
        'channels[0].confirmationTemplate.inline.body',
      ],
      [
        'the same channel twice',
        [ROAD_CLOSURES.channels[0], ROAD_CLOSURES.channels[0]],
        'channels[1].channel',
      ],
    ])('refuses %s with 400, naming the field', async (_case, channels, field) => {
      const response = await as(roads)
        .post('/api/v1/topics', { ...ROAD_CLOSURES, key: 'bad-topic', channels })
        .expect(400)
      expect((response.body.errors as { field: string }[]).map((e) => e.field)).toContain(field)
    })

    it('needs no confirmation template when the topic does not require confirmation', async () => {
      await as(roads)
        .post('/api/v1/topics', {
          key: 'ferry-delays',
          name: 'Ferry delays',
          confirmationRequired: false,
          channels: [{ channel: 'EMAIL' }],
        })
        .expect(201)
    })
  })

  describe('reading', () => {
    it('only shows a tenant its own topics', async () => {
      await as(roads).get('/api/v1/topics/road-closures').expect(200)
      const theirs = await as(other).get('/api/v1/topics/road-closures').expect(200)
      expect(theirs.body.tenantId).toBe(other.externalId)
      await as(other).get('/api/v1/topics/ferry-delays').expect(404)
    })

    it('pages through topics in key order, and filters by status', async () => {
      const first = await as(roads).get('/api/v1/topics?limit=1').expect(200)
      expect(first.body.items.map((x: { key: string }) => x.key)).toEqual(['ferry-delays'])
      const second = await as(roads)
        .get(`/api/v1/topics?limit=1&cursor=${first.body.nextCursor}`)
        .expect(200)
      expect(second.body.items.map((x: { key: string }) => x.key)).toEqual(['road-closures'])
      expect(second.body.nextCursor).toBeNull()
      const archived = await as(roads).get('/api/v1/topics?status=ARCHIVED').expect(200)
      expect(archived.body.items).toEqual([])
    })

    it("refuses Notify's credentials on a tenant route", async () => {
      await sql(
        t.schema,
        "INSERT INTO api_client (client_id, system_role, label) VALUES ('TEST-NOTIFY', 'NOTIFY', 'notify')",
      )
      await request(t.app.getHttpServer())
        .get('/api/v1/topics')
        .set('Authorization', `Bearer ${serviceToken('TEST-NOTIFY')}`)
        .expect(403)
    })
  })

  describe('updating', () => {
    it('changes only what was sent, and clears pendingExpiryMinutes with null', async () => {
      await as(roads).patch('/api/v1/topics/ferry-delays', { pendingExpiryMinutes: 60 }).expect(200)
      const response = await as(roads)
        .patch('/api/v1/topics/ferry-delays', {
          name: 'Ferry delays (BC)',
          pendingExpiryMinutes: null,
        })
        .expect(200)
      expect(response.body).toMatchObject({
        name: 'Ferry delays (BC)',
        pendingExpiryMinutes: null,
        confirmationRequired: false,
      })
    })

    it('refuses to require confirmation until every channel has a confirmation template', async () => {
      await as(roads)
        .patch('/api/v1/topics/ferry-delays', { confirmationRequired: true })
        .expect(400)
    })

    it('archives and restores a topic', async () => {
      await as(roads).patch('/api/v1/topics/ferry-delays', { status: 'ARCHIVED' }).expect(200)
      await as(roads).patch('/api/v1/topics/ferry-delays', { status: 'ACTIVE' }).expect(200)
    })
  })

  describe('channels', () => {
    it('adds a channel, then replaces its settings', async () => {
      const added = await as(roads)
        .put('/api/v1/topics/ferry-delays/channels/SMS', { smsKeyword: 'FERRY' })
        .expect(200)
      expect(added.body.channels).toContainEqual({ channel: 'SMS', smsKeyword: 'FERRY' })
      const replaced = await as(roads)
        .put('/api/v1/topics/ferry-delays/channels/SMS', {
          smsKeyword: 'FERRIES',
          welcomeTemplate: { inline: { body: 'Welcome' } },
        })
        .expect(200)
      expect(replaced.body.channels).toContainEqual({
        channel: 'SMS',
        smsKeyword: 'FERRIES',
        welcomeTemplate: { inline: { body: 'Welcome' } },
      })
    })

    it("refuses settings that don't match the channel in the path", async () => {
      const response = await as(roads)
        .put('/api/v1/topics/ferry-delays/channels/EMAIL', { smsKeyword: 'MAIL' })
        .expect(400)
      expect(response.body.errors).toEqual([
        { field: 'smsKeyword', message: 'property smsKeyword should not exist' },
      ])
      await as(roads).put('/api/v1/topics/ferry-delays/channels/FAX', {}).expect(400)
    })

    it("removes a channel, but not the topic's last one", async () => {
      await as(roads).delete('/api/v1/topics/ferry-delays/channels/SMS').expect(204)
      await as(roads).delete('/api/v1/topics/ferry-delays/channels/EMAIL').expect(409)
      await as(roads).delete('/api/v1/topics/ferry-delays/channels/SMS').expect(404)
    })
  })

  describe('filter fields', () => {
    it('adds, changes and removes a field', async () => {
      await as(roads)
        .post('/api/v1/topics/ferry-delays/filter-fields', {
          name: 'route',
          dataType: 'TEXT',
          matchType: 'EXACT',
        })
        .expect(201)
      await as(roads)
        .post('/api/v1/topics/ferry-delays/filter-fields', {
          name: 'route',
          dataType: 'TEXT',
          matchType: 'EXACT',
        })
        .expect(409)
      const changed = await as(roads)
        .patch('/api/v1/topics/ferry-delays/filter-fields/route', {
          label: 'Route',
          allowedValues: ['tsawwassen-swartz-bay'],
        })
        .expect(200)
      expect(changed.body.filterFields).toEqual([
        {
          name: 'route',
          label: 'Route',
          dataType: 'TEXT',
          matchType: 'EXACT',
          allowMultiple: true,
          required: false,
          allowedValues: ['tsawwassen-swartz-bay'],
        },
      ])
      await as(roads).delete('/api/v1/topics/ferry-delays/filter-fields/route').expect(204)
      await as(roads).delete('/api/v1/topics/ferry-delays/filter-fields/route').expect(404)
    })

    it('refuses an invalid field name or data type', async () => {
      await as(roads)
        .post('/api/v1/topics/ferry-delays/filter-fields', {
          name: 'Route',
          dataType: 'TEXT',
          matchType: 'EXACT',
        })
        .expect(400)
      await as(roads)
        .post('/api/v1/topics/ferry-delays/filter-fields', {
          name: 'route',
          dataType: 'NUMBER',
          matchType: 'EXACT',
        })
        .expect(400)
    })
  })
})
