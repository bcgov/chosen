import request from 'supertest'
import type { TestApp, TestTenant } from './support/app'
import { createTenantWithClient, createTestApp } from './support/app'
import { sql } from './support/database'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

// 555 numbers and example.com addresses only: never real recipient data.
const PHONE = '+12505550123'
const SUBSCRIBE_SMS = {
  channel: 'SMS',
  address: '(250) 555-0123',
  externalSubjectId: 'bcsc-guid-1',
  filters: { region: ['victoria', 'nanaimo'] },
  consent: {
    method: 'WEB_FORM',
    text: 'Send me road closure alerts. Reply STOP to cancel.',
    sourceIp: '203.0.113.42',
  },
}

describe('subscriptions and contacts', () => {
  let t: TestApp
  let roads: TestTenant
  let other: TestTenant

  beforeAll(async () => {
    t = await createTestApp()
    roads = await createTenantWithClient(t.schema, 'road-conditions')
    other = await createTenantWithClient(t.schema, 'wildfire-updates')
    for (const tenant of [roads, other]) {
      await as(tenant)
        .post('/api/v1/topics', {
          key: 'road-closures',
          name: 'Road closure alerts',
          channels: [
            { channel: 'EMAIL', confirmationTemplate: { notifyTemplateId: 'tmpl-1' } },
            {
              channel: 'SMS',
              smsKeyword: tenant === roads ? 'ROADS' : 'FIRE',
              confirmationTemplate: { notifyTemplateId: 'tmpl-2' },
            },
          ],
          filterFields: [
            {
              name: 'region',
              dataType: 'TEXT',
              matchType: 'EXACT',
              allowedValues: ['victoria', 'nanaimo', 'kamloops'],
            },
            { name: 'highway', dataType: 'TEXT', matchType: 'EXACT', allowMultiple: false },
          ],
        })
        .expect(201)
    }
    await as(roads)
      .post('/api/v1/topics', {
        key: 'ferry-delays',
        name: 'Ferry delays',
        confirmationRequired: false,
        channels: [{ channel: 'SMS', smsKeyword: 'FERRY' }],
      })
      .expect(201)
  })

  afterAll(async () => {
    await t?.close()
  })

  function as(tenant: TestTenant) {
    const auth = (req: request.Test) => req.set('Authorization', `Bearer ${tenant.token}`)
    const api = request(t.app.getHttpServer())
    return {
      get: (path: string) => auth(api.get(path)),
      post: (path: string, body?: object) => auth(api.post(path)).send(body),
      patch: (path: string, body: object) => auth(api.patch(path)).send(body),
      delete: (path: string) => auth(api.delete(path)),
    }
  }

  let subscriptionId: string
  let contactId: string

  describe('subscribing', () => {
    it('subscribes, pending confirmation, with the address normalised', async () => {
      const response = await as(roads)
        .post('/api/v1/topics/road-closures/subscriptions', SUBSCRIBE_SMS)
        .expect(201)
      expect(response.body).toMatchObject({
        topicKey: 'road-closures',
        channel: 'SMS',
        address: PHONE,
        externalSubjectId: 'bcsc-guid-1',
        status: 'PENDING',
        filters: { region: ['nanaimo', 'victoria'] },
        suppressed: false,
        confirmedAt: null,
        unsubscribedAt: null,
      })
      // The tenant's default window: 1440 minutes.
      const window =
        Date.parse(response.body.pendingExpiresAt) - Date.parse(response.body.createdAt)
      expect(window).toBe(1440 * 60_000)
      subscriptionId = response.body.id
      contactId = response.body.contactId
    })

    it('never writes the address or external ID to the database in plain text', async () => {
      const { rows } = await sql(t.schema, 'SELECT row_to_json(contact)::text AS row FROM contact')
      const dump = rows.map((r) => r.row as string).join('\n')
      expect(dump).not.toContain('2505550123')
      expect(dump).not.toContain('bcsc-guid-1')
    })

    it('returns an existing pending or active subscription unchanged, with 200', async () => {
      const again = await as(roads)
        .post('/api/v1/topics/road-closures/subscriptions', {
          ...SUBSCRIBE_SMS,
          address: PHONE,
          filters: { region: ['kamloops'] },
        })
        .expect(200)
      expect(again.body).toMatchObject({
        id: subscriptionId,
        filters: { region: ['nanaimo', 'victoria'] },
      })
    })

    it('makes a subscription active straight away when the topic needs no confirmation', async () => {
      const response = await as(roads)
        .post('/api/v1/topics/ferry-delays/subscriptions', { ...SUBSCRIBE_SMS, filters: undefined })
        .expect(201)
      expect(response.body).toMatchObject({ status: 'ACTIVE', pendingExpiresAt: null, contactId })
      expect(response.body.confirmedAt).not.toBeNull()
    })

    it.each([
      ['a value the field does not allow', { filters: { region: ['squamish'] } }, 422],
      ['a field the topic does not have', { filters: { district: ['x'] } }, 422],
      ['two values where one is allowed', { filters: { highway: ['1', '19'] } }, 422],
      ['a phone number that is not one', { address: '555' }, 400],
      ['an email address on the SMS channel', { address: 'person@example.com' }, 400],
      ["a consent method that is CHOSEN's own", { consent: { method: 'SMS_STOP' } }, 400],
      ['no consent', { consent: undefined }, 400],
    ])('refuses %s', async (_case, change, status) => {
      await as(roads)
        .post('/api/v1/topics/road-closures/subscriptions', {
          ...SUBSCRIBE_SMS,
          address: '+12505550199',
          ...change,
        })
        .expect(status)
    })

    it('refuses a channel the topic does not offer, and an archived topic, with 422', async () => {
      await as(roads)
        .post('/api/v1/topics/ferry-delays/subscriptions', {
          ...SUBSCRIBE_SMS,
          channel: 'EMAIL',
          address: 'person@example.com',
          filters: undefined,
        })
        .expect(422)
      await as(roads).patch('/api/v1/topics/ferry-delays', { status: 'ARCHIVED' }).expect(200)
      await as(roads)
        .post('/api/v1/topics/ferry-delays/subscriptions', {
          ...SUBSCRIBE_SMS,
          address: '+12505550199',
          filters: undefined,
        })
        .expect(422)
      await as(roads).patch('/api/v1/topics/ferry-delays', { status: 'ACTIVE' }).expect(200)
    })

    it('keeps the same address with another tenant as a separate contact', async () => {
      const response = await as(other)
        .post('/api/v1/topics/road-closures/subscriptions', SUBSCRIBE_SMS)
        .expect(201)
      expect(response.body.contactId).not.toBe(contactId)
    })
  })

  describe('changing and ending', () => {
    it('changes filters, keeping fields left out', async () => {
      const response = await as(roads)
        .patch(`/api/v1/subscriptions/${subscriptionId}`, {
          filters: { highway: ['1'] },
          actor: 'staff-4821',
        })
        .expect(200)
      expect(response.body.filters).toEqual({ region: ['nanaimo', 'victoria'], highway: ['1'] })
    })

    it('unsubscribes, and returns an unsubscribed subscription unchanged', async () => {
      const ended = await as(roads)
        .post(`/api/v1/subscriptions/${subscriptionId}/unsubscribe`, { reason: 'Asked by phone' })
        .expect(200)
      expect(ended.body).toMatchObject({ status: 'UNSUBSCRIBED', pendingExpiresAt: null })
      const again = await as(roads)
        .post(`/api/v1/subscriptions/${subscriptionId}/unsubscribe`)
        .expect(200)
      expect(again.body.unsubscribedAt).toBe(ended.body.unsubscribedAt)
    })

    it("refuses to change an unsubscribed subscription's filters", async () => {
      await as(roads)
        .patch(`/api/v1/subscriptions/${subscriptionId}`, { filters: { highway: [] } })
        .expect(409)
    })

    it('subscribes again with the new consent and filters, cancelling earlier links', async () => {
      const before = await sql(t.schema, 'SELECT token_version FROM subscription WHERE id = $1', [
        subscriptionId,
      ])
      const response = await as(roads)
        .post('/api/v1/topics/road-closures/subscriptions', {
          ...SUBSCRIBE_SMS,
          filters: { region: ['kamloops'] },
        })
        .expect(201)
      expect(response.body).toMatchObject({
        id: subscriptionId,
        status: 'PENDING',
        filters: { region: ['kamloops'] },
        unsubscribedAt: null,
      })
      const after = await sql(t.schema, 'SELECT token_version FROM subscription WHERE id = $1', [
        subscriptionId,
      ])
      expect(after.rows[0].token_version).toBeGreaterThan(before.rows[0].token_version)
    })
  })

  describe('history', () => {
    it('records every change, oldest first, and pages through them', async () => {
      const all = await as(roads)
        .get(`/api/v1/subscriptions/${subscriptionId}/consent-events`)
        .expect(200)
      expect(all.body.items.map((e: { action: string }) => e.action)).toEqual([
        'OPT_IN',
        'FILTERS_CHANGED',
        'OPT_OUT',
        'OPT_IN',
      ])
      expect(all.body.items[0]).toMatchObject({
        method: 'WEB_FORM',
        text: SUBSCRIBE_SMS.consent.text,
        sourceIp: '203.0.113.42',
      })
      expect(all.body.items[1]).toMatchObject({
        actor: 'staff-4821',
        filters: { region: ['nanaimo', 'victoria'], highway: ['1'] },
      })
      expect(all.body.items[2]).toMatchObject({ reason: 'Asked by phone' })

      const actions: string[] = []
      let cursor: string | null = null
      do {
        const page: request.Response = await as(roads)
          .get(
            `/api/v1/subscriptions/${subscriptionId}/consent-events?limit=3${cursor ? `&cursor=${cursor}` : ''}`,
          )
          .expect(200)
        actions.push(...page.body.items.map((e: { action: string }) => e.action))
        cursor = page.body.nextCursor
      } while (cursor)
      expect(actions).toEqual(['OPT_IN', 'FILTERS_CHANGED', 'OPT_OUT', 'OPT_IN'])
    })

    it('orders by when the person agreed, which the tenant may give', async () => {
      const early = await as(roads)
        .post('/api/v1/topics/ferry-delays/subscriptions', {
          ...SUBSCRIBE_SMS,
          address: '+12505550177',
          filters: undefined,
          consent: { method: 'IMPORT', capturedAt: '2020-01-01T00:00:00.000Z' },
        })
        .expect(201)
      const events = await as(roads)
        .get(`/api/v1/subscriptions/${early.body.id}/consent-events`)
        .expect(200)
      expect(events.body.items[0].occurredAt).toBe('2020-01-01T00:00:00.000Z')
    })

    it('refuses to change or delete a consent event, in the database itself', async () => {
      await expect(sql(t.schema, "UPDATE consent_event SET actor = 'someone'")).rejects.toThrow(
        /append-only/,
      )
      await expect(sql(t.schema, 'DELETE FROM consent_event')).rejects.toThrow(/append-only/)
    })
  })

  describe('listing and contacts', () => {
    it("lists a topic's subscriptions, by address or the tenant's ID for the person", async () => {
      const byAddress = await as(roads)
        .get(
          `/api/v1/topics/road-closures/subscriptions?address=${encodeURIComponent('250 555 0123')}`,
        )
        .expect(200)
      expect(byAddress.body.items.map((s: { id: string }) => s.id)).toEqual([subscriptionId])
      const bySubject = await as(roads)
        .get('/api/v1/topics/road-closures/subscriptions?externalSubjectId=bcsc-guid-1')
        .expect(200)
      expect(bySubject.body.items).toHaveLength(1)
      const none = await as(roads)
        .get('/api/v1/topics/road-closures/subscriptions?status=ACTIVE')
        .expect(200)
      expect(none.body.items).toEqual([])
    })

    it('finds a contact by address, and refuses a search with neither address nor ID', async () => {
      const found = await as(roads)
        .get(`/api/v1/contacts?address=${encodeURIComponent(PHONE)}`)
        .expect(200)
      expect(found.body.items).toEqual([
        expect.objectContaining({ id: contactId, address: PHONE, channel: 'SMS' }),
      ])
      await as(roads).get('/api/v1/contacts').expect(400)
    })

    it('shows a contact with all of its subscriptions, then unsubscribes it from everything', async () => {
      const contact = await as(roads).get(`/api/v1/contacts/${contactId}`).expect(200)
      expect(
        contact.body.subscriptions.map((s: { topicKey: string }) => s.topicKey).sort(),
      ).toEqual(['ferry-delays', 'road-closures'])
      const ended = await as(roads)
        .post(`/api/v1/contacts/${contactId}/unsubscribe-all`, {
          reason: 'Asked to stop everything',
        })
        .expect(200)
      expect(ended.body.subscriptions.map((s: { status: string }) => s.status)).toEqual([
        'UNSUBSCRIBED',
        'UNSUBSCRIBED',
      ])
    })

    it("never shows one tenant another's subscriptions or contacts", async () => {
      await as(other).get(`/api/v1/subscriptions/${subscriptionId}`).expect(404)
      await as(other).get(`/api/v1/contacts/${contactId}`).expect(404)
      await as(other).post(`/api/v1/subscriptions/${subscriptionId}/unsubscribe`).expect(404)
      await as(other).get(`/api/v1/subscriptions/${subscriptionId}/consent-events`).expect(404)
    })
  })

  describe('topic changes that subscriptions depend on', () => {
    beforeAll(async () => {
      await as(roads)
        .post('/api/v1/topics/road-closures/subscriptions', {
          ...SUBSCRIBE_SMS,
          address: '+12505550144',
          filters: { region: ['victoria'] },
        })
        .expect(201)
    })

    it('refuses to remove a channel, a field or an allowed value that subscriptions use', async () => {
      await as(roads).delete('/api/v1/topics/road-closures/channels/SMS').expect(409)
      await as(roads).delete('/api/v1/topics/road-closures/filter-fields/region').expect(409)
      const response = await as(roads)
        .patch('/api/v1/topics/road-closures/filter-fields/region', { allowedValues: ['nanaimo'] })
        .expect(409)
      expect(response.body.detail).toContain('victoria')
      await as(roads)
        .post('/api/v1/topics/road-closures/filter-fields', {
          name: 'district',
          dataType: 'TEXT',
          matchType: 'EXACT',
          required: true,
        })
        .expect(409)
    })

    it('removes a channel no live subscription uses', async () => {
      await as(roads).delete('/api/v1/topics/road-closures/channels/EMAIL').expect(204)
    })
  })
})
