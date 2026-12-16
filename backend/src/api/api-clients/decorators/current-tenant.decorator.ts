import type { ExecutionContext } from '@nestjs/common'
import { createParamDecorator, InternalServerErrorException } from '@nestjs/common'
import type { Tenant } from '../../admin/tenants/entities/tenant.entity'
import type { ServiceRequest } from '../guards/service-client.guard'

/**
 * The calling tenant, as TenantClientGuard found it from the credentials. Only valid on routes
 * that guard: anywhere else there's no tenant, and that's a bug, not a client error.
 */
export const CurrentTenant = createParamDecorator(
  (_: unknown, context: ExecutionContext): Tenant => {
    const tenant = context.switchToHttp().getRequest<ServiceRequest>().caller?.tenant
    if (!tenant) {
      throw new InternalServerErrorException(
        'CurrentTenant used on a route without TenantClientGuard',
      )
    }
    return tenant
  },
)
