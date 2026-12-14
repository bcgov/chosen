import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { channelFrom } from '../channel-presenter'
import type { Topic } from '../entities/topic.entity'
import { TopicStatus } from '../topic-status.enum'
import { CHANNELS_SCHEMA } from './channel-union'
import { EmailChannelDto } from './email-channel.dto'
import { PENDING_EXPIRY, TOPIC_STATUS_DESCRIPTION } from './fields'
import { FilterFieldResponseDto } from './filter-field-response.dto'
import { SmsChannelDto } from './sms-channel.dto'

@ApiSchema({
  name: 'Topic',
  description: 'Something people can subscribe to, with its channels and filter fields.',
})
export class TopicResponseDto {
  @ApiProperty({
    description: 'CHOSEN\'s ID for the topic. The fixed "manage subscriptions" link uses it.',
    format: 'uuid',
    example: '3f2b8c1e-6d4a-4f7e-9b21-5a8c0d7e4f10',
  })
  id!: string

  @ApiProperty({
    description:
      "The CSTAR tenant ID of the tenant that owns the topic, the same one Notify uses. Set from the caller's credential when the topic is created, never from the request, and it can't change.",
    readOnly: true,
    example: 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60',
  })
  tenantId!: string

  @ApiProperty({ description: "The tenant's own ID for the topic.", example: 'road-closures' })
  key!: string

  @ApiProperty({
    description: "The topic's name as subscribers see it.",
    example: 'Road closure alerts',
  })
  name!: string

  @ApiPropertyOptional({
    description: 'What subscribers will get. Shown on the hosted pages.',
    example: 'Closures and major delays on provincial highways in the regions you choose.',
  })
  description?: string

  @ApiProperty({ description: 'Double opt-in, for every channel of the topic.', example: true })
  confirmationRequired!: boolean

  @ApiProperty({
    ...PENDING_EXPIRY,
    description: "How long a person has to confirm, in minutes. `null` means the tenant's default.",
  })
  pendingExpiryMinutes!: number | null

  @ApiProperty({
    description: TOPIC_STATUS_DESCRIPTION,
    enum: TopicStatus,
    enumName: 'TopicStatus',
  })
  status!: TopicStatus

  @ApiProperty({ ...CHANNELS_SCHEMA, description: 'The channels the topic is offered on.' })
  channels!: (EmailChannelDto | SmsChannelDto)[]

  @ApiProperty({
    description: 'The ways subscribers can narrow the topic.',
    type: [FilterFieldResponseDto],
  })
  filterFields!: FilterFieldResponseDto[]

  @ApiProperty({
    description: 'When the topic was created.',
    format: 'date-time',
    example: '2026-10-20T17:45:00Z',
  })
  createdAt!: string

  @ApiProperty({
    description: 'When the topic, its channels or its filter fields last changed.',
    format: 'date-time',
    example: '2026-11-02T21:10:00Z',
  })
  updatedAt!: string

  /** `topic` must have its tenant, channels and filter fields loaded. */
  static from(topic: Topic): TopicResponseDto {
    const byChannel = [...topic.channels].sort((a, b) => a.channel.localeCompare(b.channel))
    const byName = [...topic.filterFields].sort((a, b) => a.name.localeCompare(b.name))
    return {
      id: topic.id,
      tenantId: topic.tenant.externalId,
      key: topic.key,
      name: topic.name,
      ...(topic.description !== null && { description: topic.description }),
      confirmationRequired: topic.confirmationRequired,
      pendingExpiryMinutes: topic.pendingExpiryMinutes,
      status: topic.status,
      channels: byChannel.map(channelFrom),
      filterFields: byName.map((field) => FilterFieldResponseDto.from(field)),
      createdAt: topic.createdAt.toISOString(),
      updatedAt: topic.updatedAt.toISOString(),
    }
  }
}
