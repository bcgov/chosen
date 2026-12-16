import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { MoreThan, Repository } from 'typeorm'
import { CstarRoleCache } from './entities/cstar-role-cache.entity'

/** How long CSTAR's answer is trusted: a role taken away in CSTAR still works this long. */
export const CSTAR_ROLE_CACHE_TTL_MS = 15_000

/**
 * Keeps CSTAR's answers about staff roles briefly, in Postgres so every pod shares them, as
 * Notify does in Redis. Its failures are never the caller's: a read that fails is a miss, and
 * a write that fails is skipped, so the worst case is the CSTAR call there would have been
 * anyway.
 */
@Injectable()
export class CstarRoleCacheStore {
  private readonly logger = new Logger(CstarRoleCacheStore.name)

  constructor(
    @InjectRepository(CstarRoleCache) private readonly cache: Repository<CstarRoleCache>,
  ) {}

  /** The cached roles, or `null` to ask CSTAR: not cached, expired, or the cache failed. */
  async read(tenantExternalId: string, ssoUserId: string): Promise<string[] | null> {
    try {
      const row = await this.cache.findOneBy({
        tenantExternalId,
        ssoUserId,
        expiresAt: MoreThan(new Date()),
      })
      return row?.roles ?? null
    } catch (error) {
      this.logger.warn(`CSTAR role cache read failed, asking CSTAR: ${messageOf(error)}`)
      return null
    }
  }

  async write(tenantExternalId: string, ssoUserId: string, roles: string[]): Promise<void> {
    try {
      await this.cache.upsert(
        {
          tenantExternalId,
          ssoUserId,
          roles,
          expiresAt: new Date(Date.now() + CSTAR_ROLE_CACHE_TTL_MS),
        },
        ['tenantExternalId', 'ssoUserId'],
      )
    } catch (error) {
      this.logger.warn(`CSTAR role cache write failed: ${messageOf(error)}`)
    }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
