import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Channel } from '../../../common/channel.enum'
import type { Filters } from '../filters'
import { SubscriptionStatus } from '../subscription-status.enum'
import { ADDRESS_DESCRIPTION, FILTERS_SCHEMA, SUBSCRIPTION_STATUS_DESCRIPTION } from './fields'

@ApiSchema({ name: 'Subscription', description: 'One contact subscribed to one topic.' })
export class SubscriptionResponseDto {
  @ApiProperty({
    description: "CHOSEN's ID for the subscription.",
    format: 'uuid',
    example: '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31',
  })
  id!: string

  @ApiProperty({ description: 'The topic subscribed to.', example: 'road-closures' })
  topicKey!: string

  @ApiProperty({
    description: "The contact (address) that's subscribed.",
    format: 'uuid',
    example: 'b41d7e92-5c3a-4a8b-9e06-1f2a3c4d5e6f',
  })
  contactId!: string

  @ApiProperty({
    description: 'How messages are delivered.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.SMS,
  })
  channel!: Channel

  @ApiProperty({
    description: `Where messages are sent. ${ADDRESS_DESCRIPTION}`,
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

  @ApiProperty({
    description: SUBSCRIPTION_STATUS_DESCRIPTION,
    enum: SubscriptionStatus,
    enumName: 'SubscriptionStatus',
  })
  status!: SubscriptionStatus

  @ApiProperty({
    ...FILTERS_SCHEMA,
    description: "The values the person chose for the topic's filter fields.",
  })
  filters!: Filters

  @ApiProperty({
    description: "The address is suppressed, so it isn't returned as a recipient even if active.",
    example: false,
  })
  suppressed!: boolean

  @ApiProperty({
    description: 'When the person subscribed, or last subscribed again.',
    format: 'date-time',
    example: '2026-11-25T02:14:07Z',
  })
  createdAt!: string

  @ApiProperty({
    description: 'When the person confirmed, or became active straight away; `null` while pending.',
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-11-25T02:15:36Z',
  })
  confirmedAt!: string | null

  @ApiProperty({
    description: 'When the subscription was unsubscribed; `null` otherwise.',
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  unsubscribedAt!: string | null

  @ApiProperty({
    description:
      "When a pending subscription will expire if not confirmed; `null` once it isn't pending.",
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  pendingExpiresAt!: string | null
}
