import { CstarRoleCacheStore } from '../src/services/cstar/cstar-role-cache.store'
import type { TestApp } from './support/app'
import { createTestApp } from './support/app'
import { sql } from './support/database'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

const TENANT = 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60'
const USER = 'A11CE0000000000000000000000000AD'

describe('CSTAR role cache, in Postgres', () => {
  let t: TestApp
  let store: CstarRoleCacheStore

  beforeAll(async () => {
    t = await createTestApp()
    store = t.app.get(CstarRoleCacheStore)
  })

  afterAll(async () => {
    await t?.close()
  })

  it('misses until something is written, then returns it', async () => {
    await expect(store.read(TENANT, USER)).resolves.toBeNull()
    await store.write(TENANT, USER, ['CHOSEN_VIEWER'])
    await expect(store.read(TENANT, USER)).resolves.toEqual(['CHOSEN_VIEWER'])
  })

  it('keeps one row per person and tenant, replaced by each write', async () => {
    await store.write(TENANT, USER, ['CHOSEN_OPERATIONS_ADMIN'])
    await expect(store.read(TENANT, USER)).resolves.toEqual(['CHOSEN_OPERATIONS_ADMIN'])
    const { rows } = await sql(t.schema, 'SELECT count(*)::int AS n FROM cstar_role_cache')
    expect(rows[0].n).toBe(1)
  })

  it('keeps answers apart by tenant', async () => {
    await expect(store.read('another-tenant', USER)).resolves.toBeNull()
  })

  it('stops returning an answer once it expires', async () => {
    await sql(t.schema, "UPDATE cstar_role_cache SET expires_at = NOW() - interval '1 second'")
    await expect(store.read(TENANT, USER)).resolves.toBeNull()
  })

  it('is an unlogged table, as a cache can be', async () => {
    const { rows } = await sql(
      t.schema,
      "SELECT relpersistence FROM pg_class WHERE relname = 'cstar_role_cache' AND relnamespace = $1::regnamespace",
      [t.schema],
    )
    expect(rows[0].relpersistence).toBe('u')
  })
})
