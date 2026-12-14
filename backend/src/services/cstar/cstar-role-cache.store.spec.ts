import type { Repository } from 'typeorm'
import { CstarRoleCacheStore } from './cstar-role-cache.store'
import type { CstarRoleCache } from './entities/cstar-role-cache.entity'

describe('CstarRoleCacheStore when the database fails', () => {
  const failing = {
    findOneBy: vi.fn().mockRejectedValue(new Error('connection lost')),
    upsert: vi.fn().mockRejectedValue(new Error('connection lost')),
  }
  const store = new CstarRoleCacheStore(failing as unknown as Repository<CstarRoleCache>)

  it('treats a failed read as a miss, so CSTAR is asked instead', async () => {
    await expect(store.read('tenant', 'user')).resolves.toBeNull()
  })

  it('skips a failed write rather than failing the request', async () => {
    await expect(store.write('tenant', 'user', ['CHOSEN_VIEWER'])).resolves.toBeUndefined()
  })
})
