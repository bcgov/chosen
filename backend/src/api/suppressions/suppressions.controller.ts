import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { clientActor, TenantClientRoutes } from '../api-clients/decorators/caller.decorator'
import { CurrentTenant } from '../api-clients/decorators/current-tenant.decorator'
import type { ServiceRequest } from '../api-clients/guards/service-client.guard'
import { CreateSuppressionDto } from './schemas/create-suppression.dto'
import { PaginatedSuppressionResponse } from './schemas/paginated-suppression-response'
import { SuppressionListQueryDto } from './schemas/suppression-list-query.dto'
import { SuppressionResponseDto } from './schemas/suppression-response.dto'
import { SuppressionsService } from './suppressions.service'

@ApiTags('Suppressions')
@TenantClientRoutes()
@Controller({ path: 'suppressions', version: '1' })
export class SuppressionsController {
  constructor(private readonly suppressions: SuppressionsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listSuppressions',
    summary: "List suppressions that affect the tenant's contacts",
    description:
      "Includes the tenant's own suppressions and shared ones (email hard bounces) that match one of its contacts. The reason for a shared suppression isn't shown. Newest first. An SMS `STOP` isn't a suppression: it unsubscribes the number's subscriptions.",
  })
  @ApiOkResponse({ description: 'A page of suppressions.', type: PaginatedSuppressionResponse })
  @ApiProblemResponses(400)
  list(
    @CurrentTenant() tenant: Tenant,
    @Query() query: SuppressionListQueryDto,
  ): Promise<PaginatedSuppressionResponse> {
    return this.suppressions.list(tenant, query)
  }

  @Post()
  @ApiOperation({
    operationId: 'createSuppression',
    summary: 'Suppress an address for this tenant',
    description:
      "Stops the tenant's topics sending to the address, without changing its subscriptions: they stay as they are, with `suppressed` set, and aren't returned as recipients. If the address is already suppressed the same way, the suppression in force is returned with `200`.",
  })
  @ApiCreatedResponse({ description: 'The suppression.', type: SuppressionResponseDto })
  @ApiOkResponse({
    description: 'Already suppressed; the suppression in force.',
    type: SuppressionResponseDto,
  })
  @ApiProblemResponses(400)
  async create(
    @CurrentTenant() tenant: Tenant,
    @Body() body: CreateSuppressionDto,
    @Req() request: ServiceRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SuppressionResponseDto> {
    const result = await this.suppressions.create(tenant, body, clientActor(request))
    response.status(result.created ? HttpStatus.CREATED : HttpStatus.OK)
    return result.suppression
  }

  @Post(':suppressionId/lift')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'liftSuppression',
    summary: "Lift one of the tenant's suppressions",
    description:
      "Only the tenant's own suppressions (manual or spam complaint) can be lifted. A shared hard bounce applies to every tenant, so one tenant can't lift it. Lifting one that's already lifted returns it unchanged.",
  })
  @ApiParam({
    name: 'suppressionId',
    description: "The suppression's ID, from `listSuppressions`.",
    format: 'uuid',
    example: '5a3c1e9f-7b2d-4d6e-8f40-2b4d6f8a0c17',
  })
  @ApiOkResponse({ description: 'The suppression, now lifted.', type: SuppressionResponseDto })
  @ApiProblemResponses(400, [403, "A shared suppression can't be lifted by a tenant."], 404)
  lift(
    @CurrentTenant() tenant: Tenant,
    @Param('suppressionId', ParseUUIDPipe) id: string,
    @Req() request: ServiceRequest,
  ): Promise<SuppressionResponseDto> {
    return this.suppressions.lift(tenant, id, clientActor(request))
  }
}
