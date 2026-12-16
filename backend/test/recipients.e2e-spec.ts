import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import http from 'node:http'
import request from 'supertest'
import { LinkPurpose, LinkTokenService } from '../src/links/link-token.service'
import { PiiCryptoService } from '../src/personal-data/pii-crypto.service'
import { RECIPIENT_BATCH_SIZE } from '../src/api/recipients/recipients.service'
import type { TestApp, TestTenant } from './support/app'
import { createTenantWithClient, createTestApp, serviceToken } from './support/app'
import { sql } from './support/database'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

// 555 numbers and example.com addresses only: never real recipient data.
const ROAD_CLOSURES = {
  key: 'road-closures',
  name: 'Road closure alerts',
  confirmationRequired: false,
  channels: [{ channel: 'EMAIL' }, { channel: 'SMS', smsKeyword: 'ROADS' }],
  filterFields: [
    {
      name: 'region',
      dataType: 'TEXT',
      matchType: 'EXACT',
      allowedValues: ['victoria', 'nanaimo', 'kamloops'],
    },
    { name: 'highway', dataType: 'TEXT', matchType: 'EXACT' },
  ],
}

interface Recipient {
  subscriptionId: string
  channel: string
  address: string
  externalSubjectId: string | null
  unsubscribeUrl: string
  oneClickUnsubscribeUrl: string
}
interface RecipientList {
  manageUrl: string
  items: Recipient[]
  count: number
}

describe('/api/v1/recipients/query', () => {
  let t: TestApp
  let roads: TestTenant
  let other: TestTenant
  const ids: Record<string, string> = {}

  const as = (tenant: TestTenant) => ({
    post: (path: string, body?: object) =>
      request(t.app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${tenant.token}`)
        .send(body),
  })

  const subscribe = async (
    tenant: TestTenant,
    name: string,
    body: object,
    topic = 'road-closures',
  ) => {
    const response = await as(tenant)
      .post(`/api/v1/topics/${topic}/subscriptions`, {
        channel: 'SMS',
        consent: { method: 'WEB_FORM' },
        ...body,
      })
      .expect(201)
    ids[name] = response.body.id
  }

  const query = (body: object, token = serviceToken('TEST-NOTIFY')) =>
    request(t.app.getHttpServer())
      .post('/api/v1/recipients/query')
      .set('Authorization', `Bearer ${token}`)
      .send({
        tenantId: roads.externalId,
        topicKey: 'road-closures',
        channel: 'SMS',
        sender: '+12505550100',
        ...body,
      })

  /** Plain node:http, so a cut connection is something the test sees, not an unhandled error. */
  const rawQuery = async (body: object) => {
    const server = t.app.getHttpServer() as http.Server
    if (!server.listening) await new Promise<void>((resolve) => server.listen(0, resolve))
    const { port } = server.address() as AddressInfo
    return new Promise<{ status: number; body: string; reset: boolean }>((resolve) => {
      const req = http.request(
        {
          port,
          method: 'POST',
          path: '/api/v1/recipients/query',
          headers: {
            authorization: `Bearer ${serviceToken('TEST-NOTIFY')}`,
            'content-type': 'application/json',
          },
        },
        (res) => {
          let text = ''
          res.on('data', (chunk: Buffer) => (text += chunk.toString()))
          res.on('end', () => resolve({ status: res.statusCode!, body: text, reset: false }))
          res.on('error', () => resolve({ status: res.statusCode!, body: text, reset: true }))
        },
      )
      req.on('error', () => resolve({ status: 0, body: '', reset: true }))
      req.end(JSON.stringify(body))
    })
  }

  const recipients = async (body: object) => {
    const response = await query(body).expect(200)
    return response.body as RecipientList
  }

  beforeAll(async () => {
    t = await createTestApp()
    roads = await createTenantWithClient(t.schema, 'road-conditions')
    other = await createTenantWithClient(t.schema, 'wildfire-updates')
    await sql(
      t.schema,
      "INSERT INTO api_client (client_id, system_role, label) VALUES ('TEST-NOTIFY', 'NOTIFY', 'notify')",
    )
    await as(roads).post('/api/v1/topics', ROAD_CLOSURES).expect(201)
    await as(other)
      .post('/api/v1/topics', {
        ...ROAD_CLOSURES,
        channels: [{ channel: 'SMS', smsKeyword: 'FIRE' }],
      })
      .expect(201)
    await as(roads)
      .post('/api/v1/topics', {
        key: 'bridge-closures',
        name: 'Bridge closures',
        channels: [
          { channel: 'SMS', smsKeyword: 'BRIDGE', confirmationTemplate: { notifyTemplateId: 'x' } },
        ],
      })
      .expect(201)

    await subscribe(roads, 'victoria', {
      address: '+12505550101',
      externalSubjectId: 'bcsc-guid-1',
      filters: { region: ['victoria'] },
    })
    await subscribe(roads, 'nanaimo', { address: '+12505550102', filters: { region: ['nanaimo'] } })
    await subscribe(roads, 'everything', { address: '+12505550103' })
    await subscribe(roads, 'victoriaHighway1', {
      address: '+12505550104',
      filters: { region: ['victoria', 'nanaimo'], highway: ['1'] },
    })
    await subscribe(roads, 'unsubscribed', { address: '+12505550105' })
    await as(roads).post(`/api/v1/subscriptions/${ids.unsubscribed}/unsubscribe`).expect(200)
    await subscribe(roads, 'email', { channel: 'EMAIL', address: 'sam@example.com' })
    await subscribe(roads, 'pending', { address: '+12505550106' }, 'bridge-closures')
    await subscribe(other, 'otherTenant', { address: '+12505550101' })
  })

  afterAll(async () => {
    await t?.close()
  })

  const idsOf = (list: RecipientList) => list.items.map((r) => r.subscriptionId).sort()
  const expected = (...names: string[]) => names.map((n) => ids[n]).sort()

  describe('who it returns', () => {
    it("returns the topic's active subscribers on the channel, from this tenant only", async () => {
      const list = await recipients({})
      expect(idsOf(list)).toEqual(expected('victoria', 'nanaimo', 'everything', 'victoriaHighway1'))
      expect(list.count).toBe(4)
    })

    it('returns email subscribers for an email send', async () => {
      const list = await recipients({ channel: 'EMAIL', sender: undefined })
      expect(list.items).toMatchObject([{ channel: 'EMAIL', address: 'sam@example.com' }])
    })

    it("matches a subscriber's filters against the event's values", async () => {
      expect(idsOf(await recipients({ filters: { region: ['victoria'] } }))).toEqual(
        expected('victoria', 'everything', 'victoriaHighway1'),
      )
      expect(
        idsOf(await recipients({ filters: { region: ['victoria'], highway: ['19'] } })),
      ).toEqual(expected('victoria', 'everything'))
      expect(
        idsOf(await recipients({ filters: { region: ['kamloops', 'nanaimo'], highway: ['1'] } })),
      ).toEqual(expected('nanaimo', 'everything', 'victoriaHighway1'))
    })

    it('treats an empty list as an event with no value for that field', async () => {
      expect(idsOf(await recipients({ filters: { region: [] } }))).toEqual(expected('everything'))
    })

    it('returns no one for a pending subscription', async () => {
      expect(await recipients({ topicKey: 'bridge-closures' })).toMatchObject({
        items: [],
        count: 0,
      })
    })

    it("returns no one for a suspended tenant's topics", async () => {
      await sql(t.schema, "UPDATE tenant SET status = 'SUSPENDED' WHERE id = $1", [roads.id])
      try {
        expect((await recipients({})).count).toBe(0)
      } finally {
        await sql(t.schema, "UPDATE tenant SET status = 'ACTIVE' WHERE id = $1", [roads.id])
      }
    })
  })

  describe('what it returns', () => {
    it('writes manageUrl first and count last, with each recipient decrypted', async () => {
      const response = await query({ filters: { region: ['victoria'], highway: ['19'] } }).expect(
        200,
      )
      expect(response.headers['content-type']).toMatch(/^application\/json/)
      expect(response.text).toMatch(/^\{"manageUrl":"[^"]+","items":\[/)
      expect(response.text).toMatch(/\],"count":2\}$/)
      const victoria = (response.body as RecipientList).items.find(
        (r) => r.subscriptionId === ids.victoria,
      )
      expect(victoria).toMatchObject({
        channel: 'SMS',
        address: '+12505550101',
        externalSubjectId: 'bcsc-guid-1',
      })
    })

    it("links to the topic's manage page, and gives each recipient two links with one signed token", async () => {
      const list = await recipients({})
      const { rows } = await sql(
        t.schema,
        "SELECT id FROM topic WHERE key = 'road-closures' AND tenant_id = $1",
        [roads.id],
      )
      expect(list.manageUrl).toBe(`https://chosen.example.test/manage/${rows[0].id}`)
      const tokens = t.app.get(LinkTokenService)
      for (const r of list.items) {
        const token = r.unsubscribeUrl.replace('https://chosen.example.test/unsubscribe/', '')
        expect(r.oneClickUnsubscribeUrl).toBe(
          `https://chosen.api.example.test/api/v1/public/unsubscribe/${token}`,
        )
        expect(tokens.verify(token)).toEqual({
          purpose: LinkPurpose.UNSUBSCRIBE,
          subjectId: r.subscriptionId,
          tokenVersion: 1,
        })
      }
    })

    it("stops giving out a subscriber's old links once they unsubscribe and come back", async () => {
      const before = (await recipients({})).items.find((r) => r.subscriptionId === ids.everything)!
      await as(roads).post(`/api/v1/subscriptions/${ids.everything}/unsubscribe`).expect(200)
      await subscribe(roads, 'everything', { address: '+12505550103' })
      const after = (await recipients({})).items.find((r) => r.subscriptionId === ids.everything)!
      expect(after.unsubscribeUrl).not.toBe(before.unsubscribeUrl)
      const version = (url: string) =>
        t.app.get(LinkTokenService).verify(url.split('/').at(-1)!)!.tokenVersion
      const { rows } = await sql(t.schema, 'SELECT token_version FROM subscription WHERE id = $1', [
        ids.everything,
      ])
      expect(version(after.unsubscribeUrl)).toBe(rows[0].token_version)
      expect(version(before.unsubscribeUrl)).toBeLessThan(rows[0].token_version)
    })
  })

  describe('refusals, before anything is streamed', () => {
    it.each([
      ['a tenant CHOSEN has no record of', { tenantId: 'cstar-nobody' }, 404],
      ['a topic the tenant does not have', { topicKey: 'no-such-topic' }, 404],
      [
        'a channel the topic does not offer',
        { topicKey: 'bridge-closures', channel: 'EMAIL', sender: undefined },
        422,
      ],
      ['a filter field the topic does not have', { filters: { district: ['x'] } }, 422],
      ['an SMS send without a sender', { sender: undefined }, 400],
      ['a sender that is not a phone number', { sender: '555' }, 400],
      ['an unknown property', { cursor: 'abc' }, 400],
    ])('refuses %s', async (_case, body, status) => {
      const response = await query(body).expect(status)
      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/)
    })

    it('refuses an archived topic with 422', async () => {
      await as(roads)
        .post('/api/v1/topics', {
          key: 'old-closures',
          name: 'Old',
          confirmationRequired: false,
          channels: [{ channel: 'SMS', smsKeyword: 'OLD' }],
        })
        .expect(201)
      await request(t.app.getHttpServer())
        .patch('/api/v1/topics/old-closures')
        .set('Authorization', `Bearer ${roads.token}`)
        .send({ status: 'ARCHIVED' })
        .expect(200)
      await query({ topicKey: 'old-closures' }).expect(422)
    })

    it("refuses a tenant's credentials: only Notify may name a tenant", async () => {
      await query({}, roads.token).expect(403)
    })
  })

  describe('large topics', () => {
    const BULK = RECIPIENT_BATCH_SIZE * 2 + 50

    beforeAll(async () => {
      await as(roads)
        .post('/api/v1/topics', {
          key: 'bulk-alerts',
          name: 'Bulk alerts',
          confirmationRequired: false,
          channels: [{ channel: 'SMS', smsKeyword: 'BULK' }],
        })
        .expect(201)
      const { rows } = await sql(t.schema, "SELECT id FROM topic WHERE key = 'bulk-alerts'")
      const crypto = t.app.get(PiiCryptoService)
      const contacts = Array.from({ length: BULK }, (_, i) => {
        const address = `+1604555${String(i).padStart(4, '0')}`
        return { id: randomUUID(), encrypted: crypto.encrypt(address), hash: crypto.hash(address) }
      })
      await sql(
        t.schema,
        `INSERT INTO contact (id, tenant_id, channel, address_encrypted, address_hash, key_version)
         SELECT id, $1, 'SMS', enc, hash, $5 FROM unnest($2::uuid[], $3::bytea[], $4::text[]) AS c(id, enc, hash)`,
        [
          roads.id,
          contacts.map((c) => c.id),
          contacts.map((c) => c.encrypted.value),
          contacts.map((c) => c.hash),
          contacts[0]!.encrypted.keyVersion,
        ],
      )
      await sql(
        t.schema,
        `INSERT INTO subscription (topic_id, contact_id, status, confirmed_at)
         SELECT $1, id, 'ACTIVE', NOW() FROM unnest($2::uuid[]) AS c(id)`,
        [rows[0].id, contacts.map((c) => c.id)],
      )
    })

    it('returns every subscriber across batches, once each, in a stable order', async () => {
      const first = await recipients({ topicKey: 'bulk-alerts' })
      expect(first.count).toBe(BULK)
      expect(first.items).toHaveLength(BULK)
      expect(new Set(first.items.map((r) => r.subscriptionId)).size).toBe(BULK)
      const second = await recipients({ topicKey: 'bulk-alerts' })
      expect(second.items.map((r) => r.subscriptionId)).toEqual(
        first.items.map((r) => r.subscriptionId),
      )
    })

    it('cuts the connection if it fails partway, so a partial list can not parse as complete', async () => {
      // An address that won't decrypt, in the second batch.
      const { rows } = await sql(
        t.schema,
        `SELECT c.id FROM subscription s JOIN contact c ON c.id = s.contact_id
         JOIN topic t ON t.id = s.topic_id WHERE t.key = 'bulk-alerts' ORDER BY s.id OFFSET $1 LIMIT 1`,
        [RECIPIENT_BATCH_SIZE + 10],
      )
      await sql(t.schema, "UPDATE contact SET address_encrypted = '\\x00' WHERE id = $1", [
        rows[0].id,
      ])
      const outcome = await rawQuery({
        tenantId: roads.externalId,
        topicKey: 'bulk-alerts',
        channel: 'SMS',
        sender: '+12505550100',
      })
      expect(outcome.status).toBe(200)
      expect(outcome.reset).toBe(true)
      expect(outcome.body.length).toBeGreaterThan(0)
      expect(() => JSON.parse(outcome.body)).toThrow()
    })
  })
})
