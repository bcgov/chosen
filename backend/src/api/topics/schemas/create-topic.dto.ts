import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator'
import { trim } from '../../../common/schemas/trim'
import { ChannelEntryDto } from './channel-entry.dto'
import { CHANNELS_SCHEMA, CHANNEL_DISCRIMINATOR } from './channel-union'
import { EmailChannelDto } from './email-channel.dto'
import { PENDING_EXPIRY, TOPIC_KEY } from './fields'
import { CreateFilterFieldDto } from './create-filter-field.dto'
import { SmsChannelDto } from './sms-channel.dto'

@ApiSchema({ name: 'TopicCreate' })
export class CreateTopicDto {
  @ApiProperty({
    description:
      "The tenant's own ID for the topic, used in URLs and by Notify: up to 64 lower-case letters or digits, in groups separated by single hyphens. For a topic that's sent for one of the tenant's Notify events, use the event's short name, so Notify can name the topic by it. Can't be changed later.",
    maxLength: 64,
    pattern: TOPIC_KEY.source,
    example: 'road-closures',
  })
  @IsString()
  @MaxLength(64)
  @Matches(TOPIC_KEY, {
    message: 'key must be lower-case letters or digits, in groups separated by single hyphens',
  })
  key!: string

  @ApiProperty({
    description: "The topic's name as subscribers see it, e.g. on the confirm and manage pages.",
    maxLength: 200,
    example: 'Road closure alerts',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string

  @ApiPropertyOptional({
    description:
      "A sentence or two telling subscribers what they'll get. Shown on the hosted pages.",
    maxLength: 2000,
    example: 'Closures and major delays on provincial highways in the regions you choose.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string

  @ApiPropertyOptional({
    description:
      'Double opt-in, for every channel of the topic. If `true`, new subscriptions stay `PENDING` until the person confirms (the link in the email; replying `YES`, or `<keyword> YES`, or the link for SMS) and expire after `pendingExpiryMinutes`. Each channel then needs a `confirmationTemplate`. Changing it affects only new subscriptions.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  confirmationRequired?: boolean

  @ApiPropertyOptional({
    ...PENDING_EXPIRY,
    description:
      "How long a person has to confirm, in minutes, when the topic requires confirmation. A subscription not confirmed in time becomes `EXPIRED` and is never sent to. At most 10080 (7 days). Leave it out, or `null`, to use the tenant's `defaultPendingExpiryMinutes`.",
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(10080)
  pendingExpiryMinutes?: number | null

  @ApiProperty({
    ...CHANNELS_SCHEMA,
    minItems: 1,
    description: 'The channels the topic is offered on, each with its own settings.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ChannelEntryDto, CHANNEL_DISCRIMINATOR)
  channels!: (EmailChannelDto | SmsChannelDto)[]

  @ApiPropertyOptional({
    description:
      'The ways subscribers can narrow the topic. Leave it out for a topic everyone gets in full.',
    type: [CreateFilterFieldDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateFilterFieldDto)
  filterFields?: CreateFilterFieldDto[]
}
