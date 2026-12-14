import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator'
import { trim } from '../../../common/schemas/trim'
import { TopicStatus } from '../topic-status.enum'
import { PENDING_EXPIRY } from './fields'

@ApiSchema({ name: 'TopicUpdate', description: 'Only the fields sent are changed.' })
export class UpdateTopicDto {
  @ApiPropertyOptional({
    description: "The topic's name as subscribers see it.",
    maxLength: 200,
    example: 'Road closure alerts',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string

  @ApiPropertyOptional({
    description: 'What subscribers will get. Shown on the hosted pages.',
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
      'Double opt-in for every channel. Turning it on needs a `confirmationTemplate` on each channel. Affects only new subscriptions.',
  })
  @IsOptional()
  @IsBoolean()
  confirmationRequired?: boolean

  @ApiPropertyOptional({
    ...PENDING_EXPIRY,
    description:
      "How long a person has to confirm, in minutes. `null` to use the tenant's default. Applies to subscriptions created from now on.",
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(10080)
  pendingExpiryMinutes?: number | null

  @ApiPropertyOptional({
    description: 'Set to `ARCHIVED` to stop offering the topic, or `ACTIVE` to bring it back.',
    enum: TopicStatus,
    enumName: 'TopicStatus',
    example: TopicStatus.ARCHIVED,
  })
  @IsOptional()
  @IsEnum(TopicStatus)
  status?: TopicStatus
}
