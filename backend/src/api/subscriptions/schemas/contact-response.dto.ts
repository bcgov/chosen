import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Channel } from '../../../common/channel.enum'
import { ADDRESS_DESCRIPTION } from './fields'

@ApiSchema({
  name: 'Contact',
  description:
    "One email address or phone number that belongs to one tenant, and the person behind it. CHOSEN creates contacts as people subscribe. A contact holds the address once, however many of the tenant's topics it's subscribed to. The same address used with two tenants is two contacts.",
})
export class ContactResponseDto {
  @ApiProperty({
    description: "CHOSEN's ID for the contact.",
    format: 'uuid',
    example: 'b41d7e92-5c3a-4a8b-9e06-1f2a3c4d5e6f',
  })
  id!: string

  @ApiProperty({
    description: 'Whether the address is an email address or a phone number.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.SMS,
  })
  channel!: Channel

  @ApiProperty({
    description: `The email address or phone number. ${ADDRESS_DESCRIPTION}`,
    example: '+12505550123',
  })
  address!: string

  @ApiPropertyOptional({
    description: "The tenant's own ID for the person, if it gave one.",
    type: String,
    nullable: true,
    example: '4f7a2c9e1b3d5f6a8c0e2b4d6f8a1c3e',
  })
  externalSubjectId!: string | null

  @ApiPropertyOptional({
    description: "When the person first confirmed this address; `null` if they haven't yet.",
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-11-25T02:15:36Z',
  })
  verifiedAt!: string | null

  @ApiProperty({
    description:
      'The address is suppressed, so nothing is sent to it until the suppression is lifted.',
    example: false,
  })
  suppressed!: boolean

  @ApiPropertyOptional({
    description: 'Set when the address was changed; the contact that took over the subscriptions.',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  replacedBy!: string | null
}
