import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { IsOptional, IsString, MaxLength } from 'class-validator'
import { ACTOR } from './fields'

@ApiSchema({ name: 'UnsubscribeRequest' })
export class UnsubscribeRequestDto {
  @ApiPropertyOptional({
    description: 'Why the subscription was ended, if known. Stored with the consent event.',
    maxLength: 500,
    example: 'Asked by phone to stop road closure texts',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string

  @ApiPropertyOptional(ACTOR)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  actor?: string
}
