import { ApiSchema } from '@nestjs/swagger'
import { PaginatedResponse } from '../../../common/schemas/paginated-response'
import { TopicResponseDto } from './topic-response.dto'

@ApiSchema({ name: 'TopicPage', description: 'A page of topics.' })
export class PaginatedTopicResponse extends PaginatedResponse(
  TopicResponseDto,
  'The topics on this page.',
) {}
