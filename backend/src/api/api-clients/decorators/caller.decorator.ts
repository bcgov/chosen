import { applyDecorators, UseGuards } from '@nestjs/common'
import { ApiSecurity } from '@nestjs/swagger'
import { ApiProblemResponses } from '../../../common/problem/api-problem-responses.decorator'
import type { ServiceRequest } from '../guards/service-client.guard'
import { TenantClientGuard } from '../guards/service-client.guard'

/**
 * For a controller whose routes a tenant's app calls: requires the tenant's credentials and
 * documents it, with the 401 and 403 every such route can return.
 */
export function TenantClientRoutes() {
  return applyDecorators(
    UseGuards(TenantClientGuard),
    ApiSecurity('tenantAuth'),
    ApiProblemResponses(401, [
      403,
      "The credentials aren't a tenant's, such as Notify's, or the tenant is suspended.",
    ]),
  )
}

/** Who made a change, for `created_by` and `updated_by`: the calling client's ID. */
export function clientActor(request: ServiceRequest): string {
  return request.caller?.client.clientId ?? 'unknown'
}
