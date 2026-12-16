import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { CstarRoleCacheStore } from './cstar-role-cache.store'

/** CSTAR IDs and SSO user IDs are GUIDs; anything else never reaches a URL. */
const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-]{1,128}$/

interface RolesResponse {
  data?: { sharedServiceRoles?: { name?: unknown }[] }
}

/**
 * Asks CSTAR, the source of truth for tenant membership, what a signed-in user may do in a
 * tenant. Calls are made with the user's own token, as CSTAR requires.
 *
 * Every page in CHOSEN's UI checks the user's roles, so switching pages quickly would otherwise
 * call CSTAR each time and hit its rate limit. Answers are kept for a few seconds in Postgres,
 * shared by every pod (CstarRoleCacheStore), as Notify keeps them in Redis. Only a member's
 * roles are kept: "not a member" and failures are always asked again, so someone just added
 * isn't turned away, and an outage can't lock anyone out.
 */
@Injectable()
export class CstarClient {
  private readonly logger = new Logger(CstarClient.name)
  private readonly baseUrl: string
  /**
   * Lookups this pod has in flight, so simultaneous requests for the same person and tenant
   * share one CSTAR call. Each entry lasts only as long as the call.
   */
  private readonly inFlight = new Map<string, Promise<string[] | null>>()

  constructor(
    config: ConfigService,
    private readonly cache: CstarRoleCacheStore,
  ) {
    this.baseUrl = config.getOrThrow<string>('CSTAR_API_URL').replace(/\/+$/, '')
  }

  /**
   * The user's CHOSEN roles in the tenant, or `null` if they aren't a member of it.
   * CSTAR being unreachable or failing is a 503, never "no roles".
   */
  async rolesFor(
    tenantExternalId: string,
    ssoUserId: string,
    authorization: string,
  ): Promise<string[] | null> {
    if (!SAFE_PATH_SEGMENT.test(tenantExternalId) || !SAFE_PATH_SEGMENT.test(ssoUserId)) {
      return null
    }
    const cached = await this.cache.read(tenantExternalId, ssoUserId)
    if (cached) return cached

    const key = `${tenantExternalId}/${ssoUserId}`
    let lookup = this.inFlight.get(key)
    if (!lookup) {
      lookup = this.fetchRoles(tenantExternalId, ssoUserId, authorization).finally(() =>
        this.inFlight.delete(key),
      )
      this.inFlight.set(key, lookup)
    }
    return lookup
  }

  private async fetchRoles(
    tenantExternalId: string,
    ssoUserId: string,
    authorization: string,
  ): Promise<string[] | null> {
    const url = `${this.baseUrl}/api/v1/tenants/${tenantExternalId}/ssousers/${ssoUserId}/shared-service-roles`
    let response: Response
    try {
      response = await fetch(url, {
        headers: { Authorization: authorization, Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      })
    } catch (error) {
      this.logger.error(
        `CSTAR roles lookup failed: ${error instanceof Error ? error.message : String(error)}`,
      )
      throw new ServiceUnavailableException(
        "CHOSEN couldn't check your access with CSTAR. Try again shortly.",
      )
    }
    if (response.status === 403 || response.status === 404) {
      return null
    }
    if (!response.ok) {
      this.logger.error(`CSTAR roles lookup returned ${response.status}`)
      throw new ServiceUnavailableException(
        "CHOSEN couldn't check your access with CSTAR. Try again shortly.",
      )
    }
    const body = (await response.json()) as RolesResponse
    const roles = (body.data?.sharedServiceRoles ?? [])
      .map((role) => role.name)
      .filter((name): name is string => typeof name === 'string')
    await this.cache.write(tenantExternalId, ssoUserId, roles)
    return roles
  }
}
