import type { ExecutionContext } from '@nestjs/common'
import { ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { InjectRepository } from '@nestjs/typeorm'
import { IsNull, Repository } from 'typeorm'
import type { KeycloakToken } from '../../../auth/keycloak-token'
import { APIGW_JWT } from '../../../auth/keycloak-token'
import { AuthenticatesCaller } from '../../../common/decorators/authenticates-caller.decorator'
import { TenantStatus } from '../../admin/tenants/tenant-status.enum'
import type { Tenant } from '../../admin/tenants/entities/tenant.entity'
import { ApiClient } from '../entities/api-client.entity'
import { SystemRole } from '../system-role.enum'

/** Who a service request is from, set on the request by the guards below. */
export interface ServiceCaller {
  client: ApiClient
  /** The tenant the client belongs to; `null` for a system client such as Notify. */
  tenant: Tenant | null
}

export interface ServiceRequest {
  user: KeycloakToken
  caller?: ServiceCaller
}

/**
 * Identifies a service from its `apigw` token: verifies the token (ApigwJwtStrategy), then
 * looks up its client ID (`azp`) among the credentials CHOSEN issued and hasn't revoked. An
 * unknown or revoked client is `401` even though Kong let the token through, because revoking
 * in CHOSEN is immediate while the portal still has the consumer.
 *
 * Subclasses say which kind of client a route accepts. The tenant always comes from here,
 * never from the request.
 *
 * Not abstract, so that a route guarded by this class itself, by mistake, refuses every
 * client with `403` instead of crashing.
 */
@AuthenticatesCaller()
@Injectable()
export class ServiceClientGuard extends AuthGuard(APIGW_JWT) {
  protected readonly logger: Logger = new Logger(ServiceClientGuard.name)

  constructor(@InjectRepository(ApiClient) private readonly clients: Repository<ApiClient>) {
    super()
  }

  /** Throws ForbiddenException if this kind of client can't use the route. Subclasses decide. */
  protected accept(_client: ApiClient, context: ExecutionContext): void {
    this.logger.error(
      `${context.getClass().name}.${context.getHandler().name} uses ServiceClientGuard ` +
        'instead of TenantClientGuard or NotifyClientGuard; refusing every request.',
    )
    throw new ForbiddenException('No kind of client is configured for this route')
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!(await super.canActivate(context))) {
      return false
    }

    const request = context.switchToHttp().getRequest<ServiceRequest>()
    const clientId = request.user.azp
    const client = clientId
      ? await this.clients.findOne({
          where: { clientId, revokedAt: IsNull() },
          relations: { tenant: true },
        })
      : null
    if (!client) {
      this.logger.warn(`Refused client ${clientId ?? '(no azp)'}: not issued by CHOSEN, or revoked`)
      throw new UnauthorizedException(
        "These credentials aren't registered with CHOSEN, or have been revoked.",
      )
    }

    this.accept(client, context)
    request.caller = { client, tenant: client.tenant }
    return true
  }
}

/** A tenant's app. Every query it makes is limited to its tenant. */
@Injectable()
export class TenantClientGuard extends ServiceClientGuard {
  protected readonly logger = new Logger(TenantClientGuard.name)

  protected accept(client: ApiClient): void {
    if (!client.tenant) {
      throw new ForbiddenException('This endpoint is for tenant credentials.')
    }
    if (client.tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('The tenant is suspended.')
    }
  }
}

/** Notify's own credentials, which belong to no tenant. */
@Injectable()
export class NotifyClientGuard extends ServiceClientGuard {
  protected readonly logger = new Logger(NotifyClientGuard.name)

  protected accept(client: ApiClient): void {
    if (client.systemRole !== SystemRole.NOTIFY) {
      throw new ForbiddenException("This endpoint is for Notify's credentials.")
    }
  }
}
