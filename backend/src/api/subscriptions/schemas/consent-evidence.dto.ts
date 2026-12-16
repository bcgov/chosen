import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { IsIP, IsISO8601, IsIn, IsOptional, IsString, MaxLength } from 'class-validator'
import { SUBSCRIBE_METHODS } from '../consent.enum'
import type { SubscribeMethod } from '../consent.enum'
import { ACTOR } from './fields'

@ApiSchema({
  name: 'ConsentEvidence',
  description: 'How the person agreed. Stored as consent evidence.',
})
export class ConsentEvidenceDto {
  @ApiProperty({
    description:
      "`WEB_FORM`: the person submitted the tenant's form. `ASSISTED`: staff subscribed them, e.g. by phone. `API`: another system subscribed them. `IMPORT`: moved from an older list; confirmation is still sent if the topic requires it.",
    enum: SUBSCRIBE_METHODS,
    example: 'WEB_FORM',
  })
  @IsIn(SUBSCRIBE_METHODS)
  method!: SubscribeMethod

  @ApiPropertyOptional({
    description:
      "Optional. The consent wording the person saw when they agreed, exactly as it was shown, with any placeholders filled in. Send the same string the app displays. Topic and filters are recorded separately, so this only needs what they don't say, such as how often messages come and how to cancel. Without it, the consent event records how and when the person subscribed, but not what they were told.",
    maxLength: 5000,
    example:
      'Send me road closure alerts by text for the regions I selected. Up to 3 messages a week. Reply STOP to cancel.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  text?: string

  @ApiPropertyOptional({
    description: 'When the person agreed. Defaults to the time of the request.',
    format: 'date-time',
    example: '2026-11-25T02:14:07Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  capturedAt?: string

  @ApiPropertyOptional({
    description: "The person's IP address, if the tenant has it.",
    example: '203.0.113.42',
  })
  @IsOptional()
  @IsIP()
  sourceIp?: string

  @ApiPropertyOptional({
    description: "The person's browser user agent, if the tenant has it.",
    maxLength: 500,
    example: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  userAgent?: string

  @ApiPropertyOptional(ACTOR)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  actor?: string
}
