import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { ContactResponseDto } from './contact-response.dto'
import { SubscriptionResponseDto } from './subscription-response.dto'

@ApiSchema({
  name: 'ContactWithSubscriptions',
  description: 'A contact, with every subscription it has with the tenant.',
})
export class ContactWithSubscriptionsResponseDto extends ContactResponseDto {
  @ApiProperty({
    description: 'Every subscription this contact has with the tenant, in any status.',
    type: [SubscriptionResponseDto],
  })
  subscriptions!: SubscriptionResponseDto[]
}
