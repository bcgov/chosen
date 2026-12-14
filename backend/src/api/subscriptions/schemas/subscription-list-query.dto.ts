import { ApiPropertyOptional } from '@nestjs/swagger'
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator'
import { Channel } from '../../../common/channel.enum'
import { PageQueryDto } from '../../../common/query/page-query.dto'
import { SubscriptionStatus } from '../subscription-status.enum'

export class SubscriptionListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Only subscriptions with this status. Leave it out for all.',
    enum: SubscriptionStatus,
    enumName: 'SubscriptionStatus',
  })
  @IsOptional()
  @IsEnum(SubscriptionStatus)
  status?: SubscriptionStatus

  @ApiPropertyOptional({
    description: 'Only this channel. Leave it out for both.',
    enum: Channel,
    enumName: 'Channel',
  })
  @IsOptional()
  @IsEnum(Channel)
  channel?: Channel

  @ApiPropertyOptional({
    description:
      'Only this email address or phone number. Exact match only; addresses are stored encrypted.',
    example: '+12505550123',
  })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  address?: string

  @ApiPropertyOptional({
    description: 'Only subscriptions with this tenant ID for the person. Exact match only.',
    example: '4f7a2c9e1b3d5f6a8c0e2b4d6f8a1c3e',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  externalSubjectId?: string
}
