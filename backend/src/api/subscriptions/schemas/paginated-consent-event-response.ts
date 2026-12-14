import { ApiSchema } from '@nestjs/swagger'
import { PaginatedResponse } from '../../../common/schemas/paginated-response'
import { ConsentEventResponseDto } from './consent-event-response.dto'

@ApiSchema({ name: 'ConsentEventPage', description: 'A page of consent events.' })
export class PaginatedConsentEventResponse extends PaginatedResponse(
  ConsentEventResponseDto,
  'The consent events on this page, oldest first.',
) {}
