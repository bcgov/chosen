import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator'
import { Channel } from '../../../common/channel.enum'
import { E164 } from '../../../common/phone'
import type { Filters } from '../../subscriptions/filters'
import { IsFilters } from '../../subscriptions/filters'
import { FILTERS_SCHEMA } from '../../subscriptions/schemas/fields'
import { TOPIC_KEY } from '../../topics/schemas/fields'

@ApiSchema({ name: 'RecipientQuery' })
export class RecipientQueryDto {
  @ApiProperty({
    description: 'The CSTAR tenant ID that Notify is sending for.',
    maxLength: 64,
    example: 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tenantId!: string

  @ApiProperty({
    description:
      "The topic the message is about. When Notify sends for an event, the event's short name.",
    maxLength: 64,
    pattern: TOPIC_KEY.source,
    example: 'road-closures',
  })
  @IsString()
  @MaxLength(64)
  @Matches(TOPIC_KEY, { message: 'topicKey must be a topic key, such as road-closures' })
  topicKey!: string

  @ApiProperty({
    description: 'The channel Notify is sending on.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.SMS,
  })
  @IsEnum(Channel)
  channel!: Channel

  @ApiPropertyOptional({
    description:
      'Required for SMS. The number Notify will send from, in E.164, used to apply suppressions a tenant limited to one sender number.',
    pattern: E164.source,
    example: '+12505550100',
  })
  @ValidateIf(
    (query: RecipientQueryDto) => query.channel === Channel.SMS || query.sender !== undefined,
  )
  @IsString()
  @Matches(E164, { message: 'sender must be a phone number in E.164, such as +12505550100' })
  sender?: string

  @ApiPropertyOptional({
    ...FILTERS_SCHEMA,
    example: { region: ['victoria'], highway: ['1'] },
    description:
      "The event's values. A subscriber matches if, for every field they chose values for, at least one is in this list. A field left out doesn't restrict anything.",
  })
  @IsOptional()
  @IsFilters()
  filters?: Filters
}
