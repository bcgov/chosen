import { ApiSchema } from '@nestjs/swagger'
import { PaginatedResponse } from '../../../common/schemas/paginated-response'
import { SubscriptionResponseDto } from './subscription-response.dto'

@ApiSchema({ name: 'SubscriptionPage', description: 'A page of subscriptions.' })
export class PaginatedSubscriptionResponse extends PaginatedResponse(
  SubscriptionResponseDto,
  'The subscriptions on this page.',
) {}
