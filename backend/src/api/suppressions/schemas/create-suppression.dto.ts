import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator'
import { Channel } from '../../../common/channel.enum'
import { E164 } from '../../../common/phone'

@ApiSchema({ name: 'SuppressionCreate' })
export class CreateSuppressionDto {
  @ApiProperty({
    description: 'The channel of the address.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.EMAIL,
  })
  @IsEnum(Channel)
  channel!: Channel

  @ApiProperty({
    description:
      'The address to stop sending to, for this tenant. Phone numbers are normalised to E.164; one without a country code is read as Canadian.',
    maxLength: 320,
    example: 'person@example.com',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  address!: string

  @ApiPropertyOptional({
    description: 'SMS only. Limit the suppression to one sender number, in E.164.',
    pattern: E164.source,
    example: '+12505550100',
  })
  @IsOptional()
  @IsString()
  @Matches(E164, { message: 'sender must be a phone number in E.164, such as +12505550100' })
  sender?: string

  @ApiPropertyOptional({
    description: "Why it's suppressed, for the tenant's staff. Never shown to the person.",
    maxLength: 500,
    example: 'Asked by phone not to be contacted',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string

  @ApiPropertyOptional({
    description:
      'Who asked, as recorded by the tenant, e.g. a staff user ID. Stored in the history.',
    maxLength: 200,
    example: 'staff-4821',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  actor?: string
}
