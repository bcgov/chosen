import { ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { CstarClient } from './cstar.client'
import type { CstarRoleCacheStore } from './cstar-role-cache.store'

const TENANT = '7c1d2b9e-0a4f-4e8b-9b1a-3f5e6d7c8a01'
const USER = 'A11CE0000000000000000000000000AD'

describe('CstarClient', () => {
  // Stands in for the Postgres cache; test/cstar-role-cache.e2e-spec.ts covers the real one.
  const cached = new Map<string, string[]>()
  const cache = {
    read: vi.fn(async (tenant: string, user: string) => cached.get(`${tenant}/${user}`) ?? null),
    write: vi.fn(async (tenant: string, user: string, roles: string[]) => {
      cached.set(`${tenant}/${user}`, roles)
    }),
  }
  const client = new CstarClient(
    new ConfigService({ CSTAR_API_URL: 'https://cstar.example.test/' }),
    cache as unknown as CstarRoleCacheStore,
  )
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    cached.clear()
    cache.write.mockClear()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  const respond = (status: number, body: unknown = {}) =>
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }))

  it("returns the user's role names, asking with the user's own token", async () => {
    respond(200, {
      data: { sharedServiceRoles: [{ name: 'CHOSEN_VIEWER' }, { name: 'CHOSEN_TOPIC_EDITOR' }] },
    })
    await expect(client.rolesFor(TENANT, USER, 'Bearer abc')).resolves.toEqual([
      'CHOSEN_VIEWER',
      'CHOSEN_TOPIC_EDITOR',
    ])
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(
      `https://cstar.example.test/api/v1/tenants/${TENANT}/ssousers/${USER}/shared-service-roles`,
    )
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer abc')
  })

  it.each([403, 404])('treats %i as not a member of the tenant', async (status) => {
    respond(status)
    await expect(client.rolesFor(TENANT, USER, 'Bearer abc')).resolves.toBeNull()
  })

  it('treats CSTAR failing or unreachable as unavailable, never as no roles', async () => {
    respond(500)
    await expect(client.rolesFor(TENANT, USER, 'Bearer abc')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    )
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    await expect(client.rolesFor(TENANT, USER, 'Bearer abc')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    )
  })

  it('answers again from the cache without calling CSTAR', async () => {
    respond(200, { data: { sharedServiceRoles: [{ name: 'CHOSEN_VIEWER' }] } })
    await client.rolesFor(TENANT, USER, 'Bearer abc')
    await expect(client.rolesFor(TENANT, USER, 'Bearer abc')).resolves.toEqual(['CHOSEN_VIEWER'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('shares one CSTAR call between simultaneous checks for the same person and tenant', async () => {
    respond(200, { data: { sharedServiceRoles: [{ name: 'CHOSEN_VIEWER' }] } })
    const results = await Promise.all(
      Array.from({ length: 5 }, () => client.rolesFor(TENANT, USER, 'Bearer abc')),
    )
    expect(results).toEqual(Array(5).fill(['CHOSEN_VIEWER']))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('never keeps "not a member" or a failure, so the next check asks CSTAR again', async () => {
    respond(404)
    await client.rolesFor(TENANT, USER, 'Bearer abc')
    respond(500)
    await expect(client.rolesFor(TENANT, USER, 'Bearer abc')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    )
    expect(cache.write).not.toHaveBeenCalled()
    respond(200, { data: { sharedServiceRoles: [{ name: 'CHOSEN_VIEWER' }] } })
    await expect(client.rolesFor(TENANT, USER, 'Bearer abc')).resolves.toEqual(['CHOSEN_VIEWER'])
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('keeps a member with no CHOSEN roles too, which is still an answer', async () => {
    respond(200, { data: { sharedServiceRoles: [] } })
    await client.rolesFor(TENANT, USER, 'Bearer abc')
    expect(cache.write).toHaveBeenCalledWith(TENANT, USER, [])
  })

  it('never puts an unexpected ID in a URL', async () => {
    await expect(client.rolesFor('../admin', USER, 'Bearer abc')).resolves.toBeNull()
    await expect(client.rolesFor(TENANT, 'a/b', 'Bearer abc')).resolves.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
