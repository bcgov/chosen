import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { RecipientResponseDto } from './recipient-response.dto'

/** Documents the response; the controller writes it as a stream, in this property order. */
@ApiSchema({
  name: 'RecipientList',
  description: 'Every recipient for the send, streamed in this property order.',
})
export class RecipientListResponseDto {
  @ApiProperty({
    description:
      'The topic\'s fixed "manage subscriptions" link, for templates that can\'t use a link per recipient.',
    format: 'uri',
    example: 'https://chosen.digital.gov.bc.ca/manage/3f2b8c1e-6d4a-4f7e-9b21-5a8c0d7e4f10',
  })
  manageUrl!: string

  @ApiProperty({ description: 'Every recipient, in a stable order.', type: [RecipientResponseDto] })
  items!: RecipientResponseDto[]

  @ApiProperty({
    description:
      "How many recipients `items` holds. Written last; if it's missing or doesn't match, the list is incomplete and mustn't be sent to.",
    minimum: 0,
    example: 2,
  })
  count!: number
}
