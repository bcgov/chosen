import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

/** CSTAR IDs and SSO user IDs are GUIDs; anything else never reaches a URL. */
const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-]{1,128}$/

interface RolesResponse {
  data?: { sharedServiceRoles?: { name?: unknown }[] }
}

/**
 * Asks CSTAR, the source of truth for tenant membership, what a signed-in user may do in a
 * tenant. Calls are made with the user's own token, as CSTAR requires.
 *
 * Nothing is cached: CHOSEN runs as several pods, and the settings and credentials routes this
 * serves are used rarely enough that a CSTAR call each time costs little.
 */
@Injectable()
export class CstarClient {
  private readonly logger = new Logger(CstarClient.name)
  private readonly baseUrl: string

  constructor(config: ConfigService) {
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
    return (body.data?.sharedServiceRoles ?? [])
      .map((role) => role.name)
      .filter((name): name is string => typeof name === 'string')
  }
}
