import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  IsDefined,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator'
import { Channel } from '../../../common/channel.enum'
import { IsFilters } from '../filters'
import type { Filters } from '../filters'
import { ConsentEvidenceDto } from './consent-evidence.dto'
import { ADDRESS_DESCRIPTION, FILTERS_SCHEMA } from './fields'

@ApiSchema({ name: 'SubscriptionCreate' })
export class CreateSubscriptionDto {
  @ApiProperty({
    description: 'How the person wants to receive messages. The topic must offer this channel.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.SMS,
  })
  @IsEnum(Channel)
  channel!: Channel

  @ApiProperty({
    description: `The email address or phone number to send to, matching \`channel\`. ${ADDRESS_DESCRIPTION}`,
    maxLength: 320,
    example: '+12505550123',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  address!: string

  @ApiPropertyOptional({
    description:
      "The tenant's own ID for the person, e.g. a user ID or BCSC GUID. Stored encrypted, never resolved. If the contact already has one, this replaces it.",
    maxLength: 200,
    example: '4f7a2c9e1b3d5f6a8c0e2b4d6f8a1c3e',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  externalSubjectId?: string

  @ApiPropertyOptional({
    ...FILTERS_SCHEMA,
    description:
      "The values the person chose for the topic's filter fields: field name to values. An empty list, or a field left out, matches anything.",
  })
  @IsOptional()
  @IsFilters()
  filters?: Filters

  @ApiProperty({ description: 'How the person agreed, kept as proof.', type: ConsentEvidenceDto })
  // ValidateNested skips a missing value, so require it explicitly.
  @IsDefined()
  @ValidateNested()
  @Type(() => ConsentEvidenceDto)
  consent!: ConsentEvidenceDto
}
