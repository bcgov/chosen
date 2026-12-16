import { ApiSchema } from '@nestjs/swagger'
import { PaginatedResponse } from '../../../../common/schemas/paginated-response'
import { TenantResponseDto } from './tenant-response.dto'

@ApiSchema({ name: 'TenantPage', description: 'A page of tenants.' })
export class PaginatedTenantResponse extends PaginatedResponse(
  TenantResponseDto,
  'The tenants on this page.',
) {}
