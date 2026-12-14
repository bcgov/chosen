import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger'
import { TenantClientRoutes } from '../api-clients/decorators/caller.decorator'
import { CurrentTenant } from '../api-clients/decorators/current-tenant.decorator'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { SubscriptionsService } from './subscriptions.service'
import { PageQueryDto } from '../../common/query/page-query.dto'
import { ConsentEventResponseDto } from './schemas/consent-event-response.dto'
import { PaginatedConsentEventResponse } from './schemas/paginated-consent-event-response'

@ApiTags('History')
@TenantClientRoutes()
@Controller({ path: 'subscriptions/:subscriptionId/consent-events', version: '1' })
export class ConsentEventsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listConsentEvents',
    summary: 'Consent history of a subscription',
    description:
      'Every change to the subscription, oldest first: the proof of what the person agreed to, how and when.',
  })
  @ApiParam({
    name: 'subscriptionId',
    description: "The subscription's ID, as returned when it was created.",
    format: 'uuid',
    example: '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31',
  })
  @ApiOkResponse({
    description: 'Consent events, oldest first.',
    type: PaginatedConsentEventResponse,
  })
  @ApiProblemResponses(400, 404)
  async list(
    @CurrentTenant() tenant: Tenant,
    @Param('subscriptionId', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ): Promise<PaginatedConsentEventResponse> {
    const page = await this.subscriptions.consentEvents(tenant, id, query.limit, query.cursor)
    return {
      items: page.items.map((event) => ConsentEventResponseDto.from(event)),
      nextCursor: page.nextCursor,
    }
  }
}
