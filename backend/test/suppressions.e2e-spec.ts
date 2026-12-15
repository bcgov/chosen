import { createHmac } from 'node:crypto'
import request from 'supertest'
import type { TestApp, TestTenant } from './support/app'
import { createTenantWithClient, createTestApp, serviceToken } from './support/app'
import { sql } from './support/database'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

// 555 numbers and example.com addresses only: never real recipient data.
const TOPIC = {
  key: 'road-closures',
  name: 'Road closure alerts',
  confirmationRequired: false,
  channels: [{ channel: 'EMAIL' }, { channel: 'SMS', smsKeyword: 'ROADS' }],
}

describe('suppressions', () => {
  let t: TestApp
  let roads: TestTenant
  let other: TestTenant
  const subscriptionIds: Record<string, string> = {}

  const as = (tenant: TestTenant) => {
    const api = request(t.app.getHttpServer())
    const auth = (req: request.Test) => req.set('Authorization', `Bearer ${tenant.token}`)
    return {
      get: (path: string) => auth(api.get(path)),
      post: (path: string, body?: object) => auth(api.post(path)).send(body),
    }
  }

  /** Signs as Notify signs its webhooks, unless told to sign something else. */
  const deliveryEvent = (
    body: object,
    { token = serviceToken('TEST-NOTIFY'), signed = JSON.stringify(body) } = {},
  ) => {
    const raw = JSON.stringify(body)
    const signature = createHmac('sha256', process.env.NOTIFY_WEBHOOK_SECRET!)
      .update(signed)
      .digest('hex')
    return request(t.app.getHttpServer())
      .post('/api/v1/inbound/delivery-events')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Signature', `sha256=${signature}`)
      .send(raw)
  }

  const recipients = async (tenant: TestTenant, channel: string, sender?: string) => {
    const response = await request(t.app.getHttpServer())
      .post('/api/v1/recipients/query')
      .set('Authorization', `Bearer ${serviceToken('TEST-NOTIFY')}`)
      .send({ tenantId: tenant.externalId, topicKey: 'road-closures', channel, sender })
      .expect(200)
    return (response.body.items as { address: string }[]).map((r) => r.address).sort()
  }

  beforeAll(async () => {
    t = await createTestApp()
    roads = await createTenantWithClient(t.schema, 'road-conditions')
    other = await createTenantWithClient(t.schema, 'wildfire-updates')
    await sql(
      t.schema,
      "INSERT INTO api_client (client_id, system_role, label) VALUES ('TEST-NOTIFY', 'NOTIFY', 'notify')",
    )
    for (const [tenant, keyword] of [
      [roads, 'ROADS'],
      [other, 'FIRE'],
    ] as const) {
      await as(tenant)
        .post('/api/v1/topics', {
          ...TOPIC,
          channels: [{ channel: 'EMAIL' }, { channel: 'SMS', smsKeyword: keyword }],
        })
        .expect(201)
    }
    const subscribe = async (
      tenant: TestTenant,
      name: string,
      channel: string,
      address: string,
    ) => {
      const response = await as(tenant)
        .post('/api/v1/topics/road-closures/subscriptions', {
          channel,
          address,
          consent: { method: 'WEB_FORM' },
        })
        .expect(201)
      subscriptionIds[name] = response.body.id
    }
    await subscribe(roads, 'samEmail', 'EMAIL', 'sam@example.com')
    await subscribe(roads, 'alexEmail', 'EMAIL', 'alex@example.com')
    await subscribe(roads, 'samSms', 'SMS', '+12505550123')
    await subscribe(roads, 'alexSms', 'SMS', '+12505550124')
    await subscribe(other, 'otherSam', 'EMAIL', 'sam@example.com')
  })

  afterAll(async () => {
    await t?.close()
  })

  describe("a tenant's own suppressions", () => {
    let manualId: string

    it('suppresses an address, normalised, and returns the one in force when asked again', async () => {
      const created = await as(roads)
        .post('/api/v1/suppressions', {
          channel: 'SMS',
          address: '(250) 555-0123',
          note: 'Asked by phone not to be contacted',
          actor: 'staff-4821',
        })
        .expect(201)
      expect(created.body).toMatchObject({
        channel: 'SMS',
        address: '+12505550123',
        sender: null,
        scope: 'TENANT',
        reason: 'MANUAL',
        note: 'Asked by phone not to be contacted',
        liftedAt: null,
      })
      manualId = created.body.id
      const again = await as(roads)
        .post('/api/v1/suppressions', { channel: 'SMS', address: '+12505550123' })
        .expect(200)
      expect(again.body.id).toBe(manualId)
    })

    it('stores the address encrypted, never in plain text', async () => {
      const { rows } = await sql(
        t.schema,
        'SELECT address_encrypted FROM suppression WHERE id = $1',
        [manualId],
      )
      expect(Buffer.from(rows[0].address_encrypted).toString('latin1')).not.toContain('5550123')
    })

    it.each([
      [
        'a sender on an email suppression',
        { channel: 'EMAIL', address: 'sam@example.com', sender: '+12505550100' },
      ],
      ['a sender that is not E.164', { channel: 'SMS', address: '+12505550124', sender: '555' }],
      ['an address that is not an email address', { channel: 'EMAIL', address: 'not-an-address' }],
    ])('refuses %s with 400', async (_case, body) => {
      await as(roads).post('/api/v1/suppressions', body).expect(400)
    })

    it('shows the suppression on the subscription and the contact, and leaves the address out of recipients', async () => {
      const subscription = await as(roads)
        .get(`/api/v1/subscriptions/${subscriptionIds.samSms}`)
        .expect(200)
      expect(subscription.body.suppressed).toBe(true)
      const alex = await as(roads)
        .get(`/api/v1/subscriptions/${subscriptionIds.alexSms}`)
        .expect(200)
      expect(alex.body.suppressed).toBe(false)
      expect(await recipients(roads, 'SMS', '+12505550100')).toEqual(['+12505550124'])
    })

    it('limits a suppression to one sender number when asked', async () => {
      await as(roads)
        .post('/api/v1/suppressions', {
          channel: 'SMS',
          address: '+12505550124',
          sender: '+12505550199',
        })
        .expect(201)
      expect(await recipients(roads, 'SMS', '+12505550199')).toEqual([])
      expect(await recipients(roads, 'SMS', '+12505550100')).toEqual(['+12505550124'])
    })

    it("lifts it, once, and the address is a recipient again; another tenant can't see or lift it", async () => {
      await as(other).post(`/api/v1/suppressions/${manualId}/lift`).expect(404)
      const lifted = await as(roads).post(`/api/v1/suppressions/${manualId}/lift`).expect(200)
      expect(lifted.body.liftedAt).not.toBeNull()
      const again = await as(roads).post(`/api/v1/suppressions/${manualId}/lift`).expect(200)
      expect(again.body.liftedAt).toBe(lifted.body.liftedAt)
      expect(await recipients(roads, 'SMS', '+12505550100')).toEqual([
        '+12505550123',
        '+12505550124',
      ])
      await as(roads)
        .post('/api/v1/suppressions', { channel: 'SMS', address: '+12505550123' })
        .expect(201)
    })
  })

  describe("Notify's delivery events", () => {
    const bounce = {
      eventId: 'evt-bounce-1',
      type: 'EMAIL_HARD_BOUNCE',
      channel: 'EMAIL',
      address: 'Sam@Example.com',
      occurredAt: '2026-12-01T16:42:10Z',
    }

    it.each([
      [
        'no signature',
        () =>
          request(t.app.getHttpServer())
            .post('/api/v1/inbound/delivery-events')
            .set('Authorization', `Bearer ${serviceToken('TEST-NOTIFY')}`)
            .send(bounce),
      ],
      [
        'a signature over a different body',
        () =>
          deliveryEvent(bounce, {
            signed: JSON.stringify({ ...bounce, address: 'x@example.com' }),
          }),
      ],
    ])('refuses %s with 401, changing nothing', async (_case, send) => {
      await send().expect(401)
      const { rows } = await sql(
        t.schema,
        'SELECT count(*)::int AS n FROM suppression WHERE reason = $1',
        ['BOUNCE'],
      )
      expect(rows[0].n).toBe(0)
    })

    it("refuses a tenant's credentials, even correctly signed", async () => {
      await deliveryEvent(bounce, { token: roads.token }).expect(403)
    })

    it('suppresses a hard-bounced address for every tenant, once however often it arrives', async () => {
      await deliveryEvent(bounce).expect(204)
      await deliveryEvent(bounce).expect(204)
      await deliveryEvent({ ...bounce, eventId: 'evt-bounce-2' }).expect(204)
      const { rows } = await sql(
        t.schema,
        "SELECT tenant_id FROM suppression WHERE reason = 'BOUNCE'",
      )
      expect(rows).toEqual([{ tenant_id: null }])
      expect(await recipients(roads, 'EMAIL')).toEqual(['alex@example.com'])
      expect(await recipients(other, 'EMAIL')).toEqual([])
    })

    it("lists a shared bounce only for tenants with the address, without its reason, and won't let them lift it", async () => {
      const list = await as(roads).get('/api/v1/suppressions?channel=EMAIL').expect(200)
      expect(list.body.items).toEqual([
        expect.objectContaining({
          address: 'sam@example.com',
          scope: 'SHARED',
          reason: null,
          note: null,
        }),
      ])
      await as(roads).post(`/api/v1/suppressions/${list.body.items[0].id}/lift`).expect(403)
      const outsider = await createTenantWithClient(t.schema, 'ferry-delays')
      expect((await as(outsider).get('/api/v1/suppressions').expect(200)).body.items).toEqual([])
    })

    it('suppresses a complained-about address for that tenant only', async () => {
      await deliveryEvent({
        eventId: 'evt-complaint-1',
        type: 'EMAIL_COMPLAINT',
        tenantId: roads.externalId,
        channel: 'EMAIL',
        address: 'alex@example.com',
        occurredAt: '2026-12-01T17:00:00Z',
      }).expect(204)
      expect(await recipients(roads, 'EMAIL')).toEqual([])
      const { rows } = await sql(
        t.schema,
        "SELECT tenant_id FROM suppression WHERE reason = 'COMPLAINT'",
      )
      expect(rows).toEqual([{ tenant_id: roads.id }])
    })

    it.each([
      ['a complaint without a tenant', { type: 'EMAIL_COMPLAINT' }, 400],
      [
        'a complaint for a tenant CHOSEN has no record of',
        { type: 'EMAIL_COMPLAINT', tenantId: 'cstar-nobody' },
        404,
      ],
      ['an email event on the SMS channel', { channel: 'SMS', address: '+12505550123' }, 422],
      [
        'SMS_OPTED_OUT, not handled yet',
        { type: 'SMS_OPTED_OUT', channel: 'SMS', address: '+12505550123', sender: '+12505550100' },
        422,
      ],
    ])('refuses %s', async (_case, change, status) => {
      await deliveryEvent({
        ...bounce,
        eventId: `evt-${status}-${Math.random()}`,
        ...change,
      }).expect(status)
    })
  })

  describe('listing', () => {
    it("pages through the tenant's suppressions newest first, and filters them", async () => {
      const all = await as(roads).get('/api/v1/suppressions?active=false').expect(200)
      expect(all.body.items.length).toBeGreaterThanOrEqual(4)
      const times = (all.body.items as { suppressedAt: string }[]).map((s) => s.suppressedAt)
      expect([...times].sort().reverse()).toEqual(times)
      const first = await as(roads).get('/api/v1/suppressions?active=false&limit=2').expect(200)
      const second = await as(roads)
        .get(`/api/v1/suppressions?active=false&limit=2&cursor=${first.body.nextCursor}`)
        .expect(200)
      const paged = [...first.body.items, ...second.body.items].map((s: { id: string }) => s.id)
      expect(paged).toEqual(all.body.items.slice(0, 4).map((s: { id: string }) => s.id))
      const active = await as(roads).get('/api/v1/suppressions').expect(200)
      expect(active.body.items.every((s: { liftedAt: string | null }) => s.liftedAt === null)).toBe(
        true,
      )
      expect(active.body.items.length).toBeLessThan(all.body.items.length)
      const one = await as(roads).get('/api/v1/suppressions?address=%2B12505550124').expect(200)
      expect(one.body.items).toEqual([expect.objectContaining({ sender: '+12505550199' })])
    })
  })
})
