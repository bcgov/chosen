import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Roles } from '../../common/decorators/roles.decorator'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import type { StaffRequest } from '../../services/cstar/tenant-user.guard'
import { TenantUserGuard } from '../../services/cstar/tenant-user.guard'
import { CstarRole } from '../../enum/cstar-role.enum'
import { definedFields } from '../../common/defined-fields'
import { Tenant } from '../admin/tenants/entities/tenant.entity'
import { TenantSettingsResponseDto } from './schemas/tenant-settings-response.dto'
import { UpdateTenantSettingsDto } from './schemas/update-tenant-settings.dto'

@ApiTags('Settings')
@ApiBearerAuth('tenantUserAuth')
@ApiHeader({
  name: 'X-Tenant-Id',
  required: true,
  description: 'The CSTAR tenant ID the signed-in user is acting for.',
  example: 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60',
})
@ApiProblemResponses(
  401,
  [403, 'Signed in, but not a member of the tenant, or without a role this needs.'],
  [503, "CHOSEN couldn't check the user's access with CSTAR."],
)
@UseGuards(TenantUserGuard)
@Controller({ path: 'tenant/settings', version: '1' })
export class TenantSettingsController {
  constructor(@InjectRepository(Tenant) private readonly tenants: Repository<Tenant>) {}

  @Get()
  @Roles(CstarRole.CHOSEN_VIEWER, CstarRole.CHOSEN_TOPIC_EDITOR, CstarRole.CHOSEN_OPERATIONS_ADMIN)
  @ApiOperation({ operationId: 'getTenantSettings', summary: "Get the tenant's settings" })
  @ApiOkResponse({ description: "The tenant's settings.", type: TenantSettingsResponseDto })
  @ApiProblemResponses([400, 'The X-Tenant-Id header is missing.'])
  get(@Req() request: StaffRequest): TenantSettingsResponseDto {
    return TenantSettingsResponseDto.from(staffTenant(request))
  }

  @Patch()
  @Roles(CstarRole.CHOSEN_OPERATIONS_ADMIN)
  @ApiOperation({
    operationId: 'updateTenantSettings',
    summary: "Change the tenant's settings",
    description: "Only the fields sent are changed. Needs the tenant's operations admin role.",
  })
  @ApiOkResponse({ description: 'The updated settings.', type: TenantSettingsResponseDto })
  @ApiProblemResponses(400)
  async update(
    @Req() request: StaffRequest,
    @Body() body: UpdateTenantSettingsDto,
  ): Promise<TenantSettingsResponseDto> {
    const tenant = staffTenant(request)
    const sent = definedFields({
      redirectUrl: body.redirectUrl,
      defaultPendingExpiryMinutes: body.defaultPendingExpiryMinutes,
    })
    if (Object.keys(sent).length > 0) {
      // Audit events for settings changes arrive with the audit_event table (step 8).
      await this.tenants.update(
        { id: tenant.id },
        { ...sent, updatedBy: request.user.idir_username ?? request.user.sub },
      )
    }
    return TenantSettingsResponseDto.from(await this.tenants.findOneByOrFail({ id: tenant.id }))
  }
}

function staffTenant(request: StaffRequest): Tenant {
  if (!request.staffTenant) {
    throw new Error('TenantSettingsController reached without TenantUserGuard')
  }
  return request.staffTenant
}
