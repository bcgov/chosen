import { ApiSchema } from '@nestjs/swagger'
import { PaginatedResponse } from '../../../common/schemas/paginated-response'
import { SuppressionResponseDto } from './suppression-response.dto'

@ApiSchema({ name: 'SuppressionPage', description: 'A page of suppressions.' })
export class PaginatedSuppressionResponse extends PaginatedResponse(
  SuppressionResponseDto,
  'The suppressions on this page, newest first.',
) {}
