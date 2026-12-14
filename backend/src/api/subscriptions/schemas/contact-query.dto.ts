import { ApiPropertyOptional } from '@nestjs/swagger'
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator'
import { Channel } from '../../../common/channel.enum'

export class ContactQueryDto {
  @ApiPropertyOptional({
    description: 'Only this channel. Leave it out for both.',
    enum: Channel,
    enumName: 'Channel',
  })
  @IsOptional()
  @IsEnum(Channel)
  channel?: Channel

  @ApiPropertyOptional({
    description: 'The email address or phone number to look for. Exact match only.',
    example: '+12505550123',
  })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  address?: string

  @ApiPropertyOptional({
    description: "The tenant's own ID for the person. Exact match only.",
    example: '4f7a2c9e1b3d5f6a8c0e2b4d6f8a1c3e',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  externalSubjectId?: string
}
