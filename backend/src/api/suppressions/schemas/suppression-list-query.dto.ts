import { ApiPropertyOptional } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator'
import { Channel } from '../../../common/channel.enum'
import { PageQueryDto } from '../../../common/query/page-query.dto'

export class SuppressionListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Only this channel. Leave it out for both.',
    enum: Channel,
    enumName: 'Channel',
  })
  @IsOptional()
  @IsEnum(Channel)
  channel?: Channel

  @ApiPropertyOptional({
    description: 'Only suppressions of this email address or phone number. Exact match only.',
    example: 'person@example.com',
  })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  address?: string

  @ApiPropertyOptional({
    description: "Only suppressions that haven't been lifted. Defaults to `true`.",
    default: true,
  })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  active: boolean = true
}
