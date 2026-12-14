import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger'
import type { KeycloakToken } from '../../../auth/keycloak-token'
import { Roles } from '../../../common/decorators/roles.decorator'
import { ChosenAdminGuard } from '../../../common/guards/chosen-admin.guard'
import { ApiProblemResponses } from '../../../common/problem/api-problem-responses.decorator'
import { SsoRole } from '../../../enum/sso-role.enum'
import { TenantsService } from './tenants.service'
import { PageQueryDto } from '../../../common/query/page-query.dto'
import { CreateTenantDto } from './schemas/create-tenant.dto'
import { PaginatedTenantResponse } from './schemas/paginated-tenant-response'
import { TenantResponseDto } from './schemas/tenant-response.dto'
import { UpdateTenantDto } from './schemas/update-tenant.dto'

/** Who made a change, as recorded in `created_by` and `updated_by`. */
function actorOf(request: { user: KeycloakToken }): string {
  return request.user.idir_username ?? request.user.sub
}

@ApiTags('Admin')
@ApiBearerAuth('adminAuth')
@ApiProblemResponses(401, [403, 'Signed in, but without the CHOSEN_ADMIN role.'])
@Controller({ path: 'admin/tenants', version: '1' })
@UseGuards(ChosenAdminGuard)
@Roles(SsoRole.CHOSEN_ADMIN)
export class AdminTenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listTenants',
    summary: 'List tenants',
    description: 'In slug order.',
  })
  @ApiOkResponse({ description: 'A page of tenants.', type: PaginatedTenantResponse })
  @ApiProblemResponses(400)
  async list(@Query() query: PageQueryDto): Promise<PaginatedTenantResponse> {
    const page = await this.tenants.list(query.limit, query.cursor)
    return {
      items: page.items.map((tenant) => TenantResponseDto.from(tenant)),
      nextCursor: page.nextCursor,
    }
  }

  @Post()
  @ApiOperation({ operationId: 'createTenant', summary: 'Register a tenant' })
  @ApiCreatedResponse({ description: 'The tenant.', type: TenantResponseDto })
  @ApiProblemResponses(400, [409, 'The `externalId` or `slug` is already registered.'])
  async create(
    @Body() body: CreateTenantDto,
    @Req() request: { user: KeycloakToken },
  ): Promise<TenantResponseDto> {
    return TenantResponseDto.from(await this.tenants.create(body, actorOf(request)))
  }

  @Patch(':tenantId')
  @ApiOperation({
    operationId: 'updateTenant',
    summary: 'Rename, suspend or reactivate a tenant',
    description: "A suspended tenant's API calls are refused and its topics return no recipients.",
  })
  @ApiParam({
    name: 'tenantId',
    description: "CHOSEN's ID for the tenant (`id`, not the CSTAR `externalId`).",
    format: 'uuid',
    example: '5b1e8f3a-2c47-4d9e-a613-0f8d2b7c9e14',
  })
  @ApiOkResponse({ description: 'The tenant.', type: TenantResponseDto })
  @ApiProblemResponses(400, 404)
  async update(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() body: UpdateTenantDto,
    @Req() request: { user: KeycloakToken },
  ): Promise<TenantResponseDto> {
    return TenantResponseDto.from(await this.tenants.update(tenantId, body, actorOf(request)))
  }
}
