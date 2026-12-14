import type { ExecutionContext } from '@nestjs/common'
import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import { AuthGuard } from '@nestjs/passport'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import type { KeycloakToken } from '../../auth/keycloak-token'
import { KEYCLOAK_JWT } from '../../auth/keycloak-token'
import { AuthenticatesCaller } from '../../common/decorators/authenticates-caller.decorator'
import { ROLES_KEY } from '../../common/decorators/roles.decorator'
import { CstarRole } from '../../enum/cstar-role.enum'
import { Tenant } from '../../api/admin/tenants/entities/tenant.entity'
import { CstarClient } from './cstar.client'

const CSTAR_ROLES = new Set<string>(Object.values(CstarRole))

export const TENANT_HEADER = 'x-tenant-id'

export interface StaffRequest {
  user: KeycloakToken
  headers: Record<string, string | string[] | undefined>
  /** The tenant the signed-in user is acting for, once the guard has checked their roles. */
  staffTenant?: Tenant
}

/**
 * For tenant staff using CHOSEN's UI, such as on the settings page.
 *
 * 1. Verifies the BC Gov SSO token (`standard` realm) and that it was issued to CHOSEN (`azp`).
 * 2. Takes the tenant from `X-Tenant-Id`, the CSTAR tenant ID the user picked, and requires it
 *    to be registered in CHOSEN.
 * 3. Asks CSTAR for the user's roles there, and requires one of the CstarRoles in `@Roles()`.
 *
 * Not being a member and not being registered look the same to the caller (`403`), so the
 * header can't be used to find out which tenants exist.
 */
@AuthenticatesCaller()
@Injectable()
export class TenantUserGuard extends AuthGuard(KEYCLOAK_JWT) {
  private readonly logger = new Logger(TenantUserGuard.name)
  private readonly clientId: string

  constructor(
    private readonly reflector: Reflector,
    private readonly cstar: CstarClient,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    config: ConfigService,
  ) {
    super()
    this.clientId = config.getOrThrow<string>('KEYCLOAK_CLIENT_ID')
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!(await super.canActivate(context))) {
      return false
    }
    const request = context.switchToHttp().getRequest<StaffRequest>()
    const token = request.user
    if (token.azp !== this.clientId) {
      throw new ForbiddenException('Token was not issued to CHOSEN')
    }

    const required = this.requiredCstarRoles(context)
    if (required.length === 0) {
      this.logger.error(
        `${context.getClass().name}.${context.getHandler().name} uses TenantUserGuard without a CstarRole in @Roles(); refusing every request.`,
      )
      throw new ForbiddenException('No role is configured for this route')
    }

    const tenantId = request.headers[TENANT_HEADER]
    if (typeof tenantId !== 'string' || tenantId.length === 0) {
      throw new BadRequestException(
        'The X-Tenant-Id header is required: the CSTAR ID of the tenant you are acting for.',
      )
    }

    const tenant = await this.tenants.findOneBy({ externalId: tenantId })
    const userId = token.idir_user_guid
    const roles =
      tenant && userId
        ? await this.cstar.rolesFor(tenantId, userId, String(request.headers.authorization))
        : null
    if (!tenant || roles === null) {
      this.logger.warn(
        `User ${token.sub} refused for tenant ${tenantId}: not registered, or not a member`,
      )
      throw new ForbiddenException("You aren't a member of this tenant in CHOSEN.")
    }
    if (!required.some((role) => roles.includes(role))) {
      throw new ForbiddenException(
        `This needs one of these roles in the tenant: ${required.join(', ')}.`,
      )
    }

    request.staffTenant = tenant
    return true
  }

  private requiredCstarRoles(context: ExecutionContext): string[] {
    const roles = this.reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    return (roles ?? []).filter((role) => CSTAR_ROLES.has(role))
  }
}
